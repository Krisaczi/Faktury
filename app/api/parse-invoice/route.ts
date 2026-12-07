import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { parseXmlInvoices } from '@/lib/parsers/xml-invoice-parser';
import { extractPdfText } from '@/lib/parsers/pdf-text-parser';
import { resolveVendor } from '@/lib/vendors/resolve-vendor';
import { runInvoiceRiskEngine } from '@/lib/risk/run-invoice-risk';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

interface ParsedInvoiceFields {
  invoiceNumber?: string;
  vendorName?: string;
  vendorNip?: string;
  invoiceDate?: string;
  dueDate?: string;
  totalAmount?: number;
  taxAmount?: number;
  currency?: string;
  sellerNip?: string;
  buyerNip?: string;
  bankAccount?: string;
  bankName?: string;
}

function parseAmountValue(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = parseFloat(raw.replace(/\s/g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isNaN(n) ? undefined : n;
}

function parseDateValue(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const t = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const dm = t.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (dm) return `${dm[3]}-${dm[2]}-${dm[1]}`;
  return undefined;
}

// Heuristic field extraction from PDF text (mirrors the parseInvoice edge function)
function parsePdfInvoiceFields(text: string): ParsedInvoiceFields | null {
  const findPattern = (patterns: RegExp[]): string | undefined => {
    for (const p of patterns) {
      const m = text.match(p);
      if (m && m[1]?.trim()) return m[1].trim();
    }
    return undefined;
  };

  const inv: ParsedInvoiceFields = {
    invoiceNumber: findPattern([
      /invoice\s*(?:no|number|#)[:\s]+([A-Z0-9\/\-]+)/i,
      /faktura\s*(?:nr|numer)[:\s]+([A-Z0-9\/\-]+)/i,
      /nr\s+faktury[:\s]+([A-Z0-9\/\-]+)/i,
    ]),
    vendorName: findPattern([
      /(?:vendor|seller|sold by|sprzedawca|wystawca)[:\s]+([^\n]+)/i,
      /^([A-Z][a-zA-Z\s&.,]+(?:Sp\.\s*z\s*o\.o|S\.A\.|Ltd|GmbH|Inc)\.?)/m,
    ]),
    vendorNip: findPattern([
      /NIP[:\s]+(\d{10}|\d{3}-\d{3}-\d{2}-\d{2}|\d{3}-\d{2}-\d{2}-\d{3})/i,
    ]),
    invoiceDate: parseDateValue(findPattern([
      /(?:invoice date|issue date|data wystawienia|date)[:\s]+(\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{4}|\d{4}-\d{2}-\d{2})/i,
    ])),
    dueDate: parseDateValue(findPattern([
      /(?:due date|payment date|termin p[łl]atno[śs]ci)[:\s]+(\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{4}|\d{4}-\d{2}-\d{2})/i,
    ])),
    totalAmount: parseAmountValue(findPattern([
      /(?:total|amount due|do zap[łl]aty|razem)[:\s]+([0-9\s,.]+)/i,
    ])),
    taxAmount: parseAmountValue(findPattern([
      /(?:vat|tax amount|kwota vat)[:\s]+([0-9\s,.]+)/i,
    ])),
    currency: findPattern([/\b(PLN|EUR|USD|GBP|CHF|CZK)\b/]),
    sellerNip: findPattern([
      /NIP[:\s]+(\d{10}|\d{3}-\d{3}-\d{2}-\d{2})/i,
    ]),
    bankAccount: findPattern([
      /(?:bank account|IBAN|nr rachunku)[:\s]+([\dA-Z\s]{15,34})/i,
      /([A-Z]{2}\d{2}[\dA-Z]{11,29})/,
    ]),
  };

  if (!inv.invoiceNumber && !inv.invoiceDate && !inv.totalAmount) return null;
  return inv;
}

function parseCsvInvoices(content: string): {
  invoices: ParsedInvoiceFields[];
  errors: { message: string; context?: string }[];
} {
  const lines = content.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) {
    return { invoices: [], errors: [{ message: 'CSV must have a header row and at least one data row' }] };
  }

  const FIELD_ALIASES: Record<string, string[]> = {
    invoiceNumber:  ['invoice_number', 'invoice number', 'number', 'nr', 'faktura'],
    vendorName:     ['vendor_name', 'vendor', 'seller', 'sprzedawca', 'name'],
    vendorNip:      ['vendor_nip', 'seller_nip', 'nip', 'tax_id'],
    invoiceDate:    ['invoice_date', 'issue_date', 'date', 'data_wystawienia'],
    dueDate:        ['due_date', 'payment_date', 'termin_platnosci'],
    totalAmount:    ['total_amount', 'total', 'amount', 'gross', 'wartosc'],
    taxAmount:      ['tax_amount', 'tax', 'vat', 'kwota_vat'],
    currency:       ['currency', 'waluta'],
    sellerNip:      ['seller_nip', 'nip_sprzedawcy', 'nip'],
    buyerNip:       ['buyer_nip', 'nip_nabywcy'],
    bankAccount:    ['bank_account', 'iban', 'account', 'nr_rachunku'],
  };

  const parseRow = (line: string): string[] =>
    line.split(',').map((cell) => cell.trim().replace(/^["']|["']$/g, '').trim());

  const headers = parseRow(lines[0]).map((h) => h.toLowerCase());

  const colIndex: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    for (const alias of aliases) {
      const idx = headers.indexOf(alias);
      if (idx !== -1 && colIndex[field] === undefined) {
        colIndex[field] = idx;
        break;
      }
    }
  }

  const invoices: ParsedInvoiceFields[] = [];
  const errors: { message: string; context?: string }[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = parseRow(lines[i]);
    const get = (field: string): string | undefined => {
      const idx = colIndex[field];
      return idx !== undefined ? cells[idx] || undefined : undefined;
    };

    const inv: ParsedInvoiceFields = {
      invoiceNumber: get('invoiceNumber'),
      vendorName:    get('vendorName'),
      vendorNip:     get('vendorNip'),
      invoiceDate:   parseDateValue(get('invoiceDate')),
      dueDate:       parseDateValue(get('dueDate')),
      totalAmount:   parseAmountValue(get('totalAmount')),
      taxAmount:     parseAmountValue(get('taxAmount')),
      currency:      get('currency') ?? 'PLN',
      sellerNip:     get('sellerNip') ?? get('vendorNip'),
      buyerNip:      get('buyerNip'),
      bankAccount:   get('bankAccount'),
    };

    if (!inv.invoiceNumber && !inv.invoiceDate && !inv.totalAmount) {
      errors.push({ message: 'Row has no recognizable invoice fields', context: `Row ${i + 1}` });
      continue;
    }
    invoices.push(inv);
  }

  return { invoices, errors };
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await getSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { fileUrl, storagePath, uploadSessionId, companyId, fileType } = body as {
      fileUrl: string;
      storagePath?: string;
      uploadSessionId: string;
      companyId: string;
      fileType: string;
    };

    if ((!fileUrl && !storagePath) || !uploadSessionId || !companyId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Prefer the stable storage path ("invoices/companies/...") over the
    // short-lived signed URL so the invoice row keeps a permanent reference.
    const storedRef = storagePath ?? fileUrl;

    // Verify the session belongs to this user's company
    const { data: session, error: sessionError } = await supabase
      .from('upload_sessions')
      .select('id, company_id, status')
      .eq('id', uploadSessionId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (sessionError || !session) {
      return NextResponse.json({ error: 'Upload session not found or access denied' }, { status: 403 });
    }

    // Mark session as processing
    await supabase
      .from('upload_sessions')
      .update({ status: 'processing' })
      .eq('id', uploadSessionId);

    // Create a parse job for polling
    const { data: job, error: jobError } = await supabase
      .from('parse_jobs')
      .insert({
        upload_session_id: uploadSessionId,
        status: 'processing',
        progress: 0,
      })
      .select('id')
      .single();

    if (jobError || !job) {
      return NextResponse.json({ error: 'Failed to create parse job' }, { status: 500 });
    }

    await parseAndIngest({
      supabase,
      fileUrl: storedRef,
      uploadSessionId,
      companyId,
      userId: user.id,
      jobId: job.id,
      fileType,
    });

    return NextResponse.json({ jobId: job.id, status: 'completed' });
  } catch (err) {
    console.error('[parse-invoice]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function parseAndIngest({
  supabase,
  fileUrl,
  uploadSessionId,
  companyId,
  userId,
  jobId,
  fileType,
}: {
  supabase: Awaited<ReturnType<typeof getSupabaseServerClient>>;
  fileUrl: string;
  uploadSessionId: string;
  companyId: string;
  userId: string;
  jobId: string;
  fileType: string;
}) {
  let invoicesCreated = 0;
  let flagsCreated = 0;
  let errorCount = 0;
  const errors: { message: string; context?: string }[] = [];

  try {
    // Download the file: signed URL directly, storage path via a fresh signed URL
    let downloadUrl = fileUrl;
    if (!fileUrl.startsWith('http')) {
      const ref = fileUrl.replace(/^invoices\//, '');
      const { data: signed, error: signErr } = await supabase.storage
        .from('invoices')
        .createSignedUrl(ref, 300);
      if (signErr || !signed?.signedUrl) {
        throw new Error(`Failed to generate download URL: ${signErr?.message ?? 'unknown'}`);
      }
      downloadUrl = signed.signedUrl;
    }

    const response = await fetch(downloadUrl);
    if (!response.ok) {
      throw new Error(`Failed to download file: ${response.statusText}`);
    }

    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > MAX_FILE_SIZE) {
      throw new Error('File exceeds 50MB limit');
    }

    // Read the body ONCE — a fetch response body cannot be consumed twice
    const fileBuffer = await response.arrayBuffer();
    const fileContent = new TextDecoder().decode(fileBuffer);
    const normalizedType = fileType.toLowerCase();

    if (normalizedType === 'xml' || fileUrl.toLowerCase().endsWith('.xml')) {
      const result = await parseXmlInvoices(fileContent);

      for (const inv of result.invoices) {
        // Resolve (or create) vendor before inserting the invoice
        const vendorId = await resolveVendor(supabase, companyId, userId, {
          name:             inv.seller?.name ?? inv.vendorName,
          nip:              inv.sellerNip    ?? inv.vendorNip,
          addressStreet:    inv.seller?.street     ?? null,
          addressZip:       inv.seller?.postalCode ?? null,
          addressCity:      inv.seller?.city       ?? null,
        });

        const { data: invoice, error: invError } = await supabase
          .from('invoices')
          .insert({
            company_id: companyId,
            vendor_id: vendorId,
            invoice_number: inv.invoiceNumber ?? null,
            invoice_date: inv.invoiceDate ?? null,
            issue_date: inv.invoiceDate ?? null,
            due_date: inv.dueDate ?? null,
            amount: inv.totalAmount ?? null,
            total_amount: inv.totalAmount ?? null,
            tax_amount: inv.taxAmount ?? null,
            currency: inv.currency ?? 'PLN',
            seller_name: inv.seller?.name ?? inv.vendorName ?? null,
            seller_nip: inv.sellerNip ?? null,
            buyer_nip: inv.buyerNip ?? null,
            bank_account: inv.bankAccount ?? null,
            raw_file_url: fileUrl,
            upload_session_id: uploadSessionId,
            overall_risk: null,
          })
          .select('id')
          .single();

        if (invError || !invoice) {
          errorCount++;
          errors.push({ message: invError?.message ?? 'Insert failed', context: inv.invoiceNumber });
          continue;
        }

        invoicesCreated++;

        try {
          const risk = await runInvoiceRiskEngine(supabase, companyId, invoice.id);
          flagsCreated += risk.findings.length;
        } catch (riskErr) {
          errorCount++;
          errors.push({
            message: riskErr instanceof Error ? riskErr.message : 'Risk analysis failed',
            context: inv.invoiceNumber,
          });
        }
      }

      // Collect XML parsing errors
      for (const xmlErr of result.errors) {
        errorCount++;
        errors.push({ message: xmlErr.message, context: xmlErr.context });
      }
    } else {
      // PDF / CSV: extract fields from the document text
      let parsedInvoices: ParsedInvoiceFields[] = [];
      const parseErrors: { message: string; context?: string }[] = [];

      if (normalizedType === 'pdf') {
        const pdf = await extractPdfText(new Uint8Array(fileBuffer));
        const inv = parsePdfInvoiceFields(pdf.fullText);
        if (inv) {
          parsedInvoices = [inv];
        } else if (!pdf.fullText.trim()) {
          parseErrors.push({ message: 'W pliku PDF nie znaleziono tekstu, który można wyodrębnić (może to być skan lub dokument składający się wyłącznie z obrazów)' });
        } else {
          parseErrors.push({ message: 'Nie udało się wyodrębnić pól faktury z pliku PDF', context: 'pdf' });
        }
      } else if (normalizedType === 'csv') {
        const csv = parseCsvInvoices(fileContent);
        parsedInvoices = csv.invoices;
        parseErrors.push(...csv.errors);
      }

      if (parsedInvoices.length === 0) {
        // Fallback: keep a placeholder row so the upload is not silently lost
        const { data: invoice, error: invError } = await supabase
          .from('invoices')
          .insert({
            company_id: companyId,
            raw_file_url: fileUrl,
            upload_session_id: uploadSessionId,
            currency: 'PLN',
          })
          .select('id')
          .single();

        if (!invError && invoice) invoicesCreated++;
        errorCount += parseErrors.length;
        errors.push(...parseErrors);
      } else {
        for (const inv of parsedInvoices) {
          const vendorId = await resolveVendor(supabase, companyId, userId, {
            name: inv.vendorName ?? null,
            nip:  inv.vendorNip ?? inv.sellerNip ?? null,
          });

          const { data: invoice, error: invError } = await supabase
            .from('invoices')
            .insert({
              company_id: companyId,
              vendor_id: vendorId,
              invoice_number: inv.invoiceNumber ?? null,
              invoice_date: inv.invoiceDate ?? null,
              issue_date: inv.invoiceDate ?? null,
              due_date: inv.dueDate ?? null,
              amount: inv.totalAmount ?? null,
              total_amount: inv.totalAmount ?? null,
              tax_amount: inv.taxAmount ?? null,
              currency: inv.currency ?? 'PLN',
              seller_name: inv.vendorName ?? null,
              seller_nip: inv.sellerNip ?? inv.vendorNip ?? null,
              buyer_nip: inv.buyerNip ?? null,
              bank_account: inv.bankAccount ?? null,
              bank_account_number: inv.bankAccount ?? null,
              raw_file_url: fileUrl,
              upload_session_id: uploadSessionId,
              overall_risk: null,
            })
            .select('id')
            .single();

          if (invError || !invoice) {
            errorCount++;
            errors.push({ message: invError?.message ?? 'Insert failed', context: inv.invoiceNumber });
            continue;
          }

          invoicesCreated++;

          try {
            const risk = await runInvoiceRiskEngine(supabase, companyId, invoice.id);
            flagsCreated += risk.findings.length;
          } catch (riskErr) {
            errorCount++;
            errors.push({
              message: riskErr instanceof Error ? riskErr.message : 'Risk analysis failed',
              context: inv.invoiceNumber,
            });
          }
        }
      }
    }

    // Update upload session
    await supabase.from('upload_sessions').update({
      status: errorCount > 0 && invoicesCreated === 0 ? 'failed' : 'completed',
      invoices_created: invoicesCreated,
      flags_created: flagsCreated,
      error_count: errorCount,
      error_detail: errors as unknown as never,
    }).eq('id', uploadSessionId);

    // Update parse job
    await supabase.from('parse_jobs').update({
      status: 'completed',
      progress: 100,
      result: {
        invoicesCreated,
        flagsCreated,
        errorCount,
        errors,
      } as unknown as never,
    }).eq('id', jobId);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    await supabase.from('parse_jobs').update({
      status: 'failed',
      progress: 0,
      result: { error: message } as unknown as never,
    }).eq('id', jobId);

    await supabase.from('upload_sessions').update({
      status: 'failed',
      error_count: 1,
      error_detail: [{ message }] as unknown as never,
    }).eq('id', uploadSessionId);
  }
}
