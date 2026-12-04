'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { pl } from 'date-fns/locale';
import {
  ArrowLeft,
  Download,
  FileText,
  Building2,
  TriangleAlert as AlertTriangle,
  CircleCheck as CheckCircle,
  ChevronRight,
  Flag,
  MessageSquare,
  Shield,
  ExternalLink,
  RefreshCw,
  Check,
  X,
  Info,
  Plus,
  ChevronsUp,
  History,
  ChevronDown,
  ClipboardList,
  Lock,
  Trash2,
  FileDown,
  Eye,
  Maximize2,
  ShieldCheck,
  ShieldX,
  ShieldAlert,
  ShieldOff,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import {
  useInvoiceDetail,
  useVendorSummary,
  useInvoiceAuditLog,
  type InvoiceFlag,
  type AuditLogEntry,
  type InvoiceCompany,
} from '@/hooks/use-invoice-detail';
import { InvoicePdfPreviewCard } from '@/components/invoice/invoice-pdf-preview-card';
import { RiskFindingsCard } from '@/components/invoice/risk-findings-card';
import { useUserRole } from '@/hooks/use-user-role';
import type { BBox } from '@/types/invoice-item';
import type { WhiteListStatus } from '@/hooks/use-invoice-detail';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(date: string | null | undefined) {
  if (!date) return '—';
  try { return format(parseISO(date), 'MMM d, yyyy'); } catch { return date; }
}

function fmtFlagDate(date: string | null | undefined) {
  if (!date) return '—';
  try { return format(parseISO(date), 'd MMM yyyy, HH:mm', { locale: pl }); } catch { return date; }
}

function fmtDateTime(date: string | null | undefined) {
  if (!date) return '—';
  try { return format(parseISO(date), 'MMM d, yyyy · HH:mm:ss'); } catch { return date; }
}

function fmtCurrency(amount: number | null | undefined, currency = 'PLN') {
  if (amount === null || amount === undefined) return '—';
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency }).format(amount);
}

function sanitize(text: string) {
  return text.replace(/[<>&"']/g, (c) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c] ?? c)
  );
}

function formatIBAN(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\s+/g, '');
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function companyAddress(c: InvoiceCompany | null | undefined): string | null {
  if (!c) return null;
  const parts = [
    c.street,
    c.address_line2,
    [c.zip, c.city].filter(Boolean).join(' '),
    c.country,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

// ─── Risk badge ───────────────────────────────────────────────────────────────

const RISK_LEVEL_LABEL: Record<string, string> = {
  low:      'Niski',
  medium:   'Średni',
  high:     'Wysoki',
  critical: 'Krytyczny',
};

function RiskBadge({ level }: { level: string | null | undefined }) {
  if (!level) return <Badge variant="outline" className="text-slate-400 border-slate-200 dark:border-slate-700 text-xs">—</Badge>;
  const styles: Record<string, string> = {
    critical: 'bg-red-200    text-red-800    border-red-300    dark:bg-red-900/50    dark:text-red-300    dark:border-red-700',
    high:     'bg-red-100    text-red-700    border-red-200    dark:bg-red-900/30    dark:text-red-400    dark:border-red-800',
    medium:   'bg-amber-100  text-amber-700  border-amber-200  dark:bg-amber-900/30  dark:text-amber-400  dark:border-amber-800',
    low:      'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800',
  };
  return (
    <Badge variant="outline" className={cn('font-semibold text-xs', styles[level] ?? '')}>
      {RISK_LEVEL_LABEL[level] ?? level}
    </Badge>
  );
}

// ─── Severity badge ───────────────────────────────────────────────────────────

function SeverityBadge({ severity }: { severity: InvoiceFlag['severity'] }) {
  const styles: Record<string, string> = {
    critical: 'bg-red-200    text-red-800    border-red-300    dark:bg-red-900/50    dark:text-red-300',
    high:     'bg-red-100    text-red-700    border-red-200    dark:bg-red-900/30    dark:text-red-400',
    medium:   'bg-amber-100  text-amber-700  border-amber-200  dark:bg-amber-900/30  dark:text-amber-400',
    low:      'bg-sky-100    text-sky-700    border-sky-200    dark:bg-sky-900/30    dark:text-sky-400',
    info:     'bg-slate-100  text-slate-600  border-slate-200  dark:bg-slate-800     dark:text-slate-400',
  };
  return (
    <Badge variant="outline" className={cn('text-xs font-medium', styles[severity] ?? '')}>
      {SEVERITY_LABEL[severity] ?? severity}
    </Badge>
  );
}

// ─── Flag status icon ─────────────────────────────────────────────────────────

const FLAG_STATUS_LABEL: Record<InvoiceFlag['status'], string> = {
  open:         'Otwarta',
  acknowledged: 'Uznana',
  dismissed:    'Odrzucona',
  escalated:    'Eskalowana',
};

function FlagStatusIcon({ status }: { status: InvoiceFlag['status'] }) {
  if (status === 'acknowledged') return <Check className="w-3.5 h-3.5 text-emerald-500" />;
  if (status === 'dismissed')    return <X className="w-3.5 h-3.5 text-slate-400" />;
  if (status === 'escalated')    return <ChevronsUp className="w-3.5 h-3.5 text-red-500" />;
  return <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />;
}

// ─── White List badge ───────────────────────────────────────────────────────

function WhiteListBadge({ status }: { status: WhiteListStatus | null | undefined }) {
  if (!status) return <Badge variant="outline" className="text-slate-400 border-slate-200 dark:border-slate-700 text-xs">—</Badge>;
  const styles: Record<string, string> = {
    VALID:      'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800',
    INVALID:    'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800',
    NOT_FOUND:  'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800',
    ERROR:      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  };
  const labels: Record<string, string> = {
    VALID: 'Verified',
    INVALID: 'Not on White List',
    NOT_FOUND: 'Vendor not found',
    ERROR: 'Verification unavailable',
  };
  return (
    <Badge variant="outline" className={cn('text-xs font-semibold', styles[status] ?? '')}>
      {labels[status] ?? status}
    </Badge>
  );
}

function WhiteListIcon({ status }: { status: WhiteListStatus | null | undefined }) {
  if (!status) return null;
  const icons: Record<string, React.ReactNode> = {
    VALID:     <ShieldCheck className="w-4 h-4 text-emerald-500" />,
    INVALID:   <ShieldX className="w-4 h-4 text-red-500" />,
    NOT_FOUND: <ShieldAlert className="w-4 h-4 text-amber-500" />,
    ERROR:     <ShieldOff className="w-4 h-4 text-slate-400" />,
  };
  return icons[status] ?? null;
}

// ─── MetaRow ──────────────────────────────────────────────────────────────────

function MetaRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <span className="text-sm text-slate-500 dark:text-slate-400 flex-shrink-0 w-36">{label}</span>
      <span
        className={cn(
          'text-sm text-right text-slate-900 dark:text-slate-100 min-w-0 break-all',
          mono && 'font-mono text-xs'
        )}
      >
        {value ?? '—'}
      </span>
    </div>
  );
}

// ─── Add Flag Dialog ──────────────────────────────────────────────────────────

const FLAG_TYPES = [
  'duplicate_invoice',
  'split_payment_violation',
  'suspicious_nip',
  'blacklisted_bank_account',
  'amount_anomaly',
  'missing_fields',
  'date_discrepancy',
  'vendor_mismatch',
  'manual',
] as const;

const FLAG_TYPE_LABEL: Record<string, string> = {
  duplicate_invoice:        'Zduplikowana faktura',
  split_payment_violation:  'Naruszenie podzielonej płatności',
  suspicious_nip:           'Podejrzany NIP',
  blacklisted_bank_account: 'Rachunek na czarnej liście',
  amount_anomaly:           'Anomalia kwoty',
  missing_fields:           'Brakujące pola',
  date_discrepancy:         'Rozbieżność dat',
  vendor_mismatch:          'Niezgodność dostawcy',
  manual:                   'Ręczna',
};

const SEVERITY_LABEL: Record<InvoiceFlag['severity'], string> = {
  info:     'Informacja',
  low:      'Niski',
  medium:   'Średni',
  high:     'Wysoki',
  critical: 'Krytyczny',
};

function AddFlagDialog({
  onAdd,
}: {
  onAdd: (payload: { type: string; severity: InvoiceFlag['severity']; message: string }) => Promise<void>;
}) {
  const [open, setOpen]             = useState(false);
  const [type, setType]             = useState<string>('manual');
  const [severity, setSeverity]     = useState<InvoiceFlag['severity']>('medium');
  const [message, setMessage]       = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr]               = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) { setErr('Wiadomość jest wymagana'); return; }
    if (trimmed.length > 500) { setErr('Wiadomość musi mieć mniej niż 500 znaków'); return; }
    setErr('');
    setSubmitting(true);
    try {
      await onAdd({ type, severity, message: sanitize(trimmed) });
      setOpen(false);
      setMessage('');
      setType('manual');
      setSeverity('medium');
    } catch {
      setErr('Nie udało się dodać flagi. Spróbuj ponownie.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 h-8 text-xs border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/30"
          aria-label="Add manual risk flag"
        >
          <Plus className="w-3.5 h-3.5" />
          Dodaj Flagę
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Dodaj flagę ryzyka</DialogTitle>
          <DialogDescription>
            Ręcznie oznacz tę fakturę do weryfikacji. Flagi są rejestrowane i widoczne dla Twojego zespołu.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {err && (
            <div role="alert" className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/10 px-3 py-2.5 rounded-lg border border-red-200 dark:border-red-800">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {err}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="flag-type">Rodzaj</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger id="flag-type" className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FLAG_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {FLAG_TYPE_LABEL[t] ?? t.replace(/_/g, ' ')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="flag-severity">Poziom</Label>
              <Select value={severity} onValueChange={(v) => setSeverity(v as InvoiceFlag['severity'])}>
                <SelectTrigger id="flag-severity" className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['info', 'low', 'medium', 'high', 'critical'] as const).map((s) => (
                    <SelectItem key={s} value={s}>{SEVERITY_LABEL[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="flag-message">
              Wiadomość{' '}
              <span className="text-slate-400 text-xs font-normal">({message.length}/500)</span>
            </Label>
            <Textarea
              id="flag-message"
              placeholder="Dodaj opis…"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              rows={3}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Anuluj</Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {submitting
                ? <><RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />Dodawanie…</>
                : 'Dodaj flagę'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Review Dialog ────────────────────────────────────────────────────────────

function ReviewDialog({
  onSubmit,
}: {
  onSubmit: (status: string, note?: string) => Promise<void>;
}) {
  const [open, setOpen]             = useState(false);
  const [status, setStatus]         = useState('reviewed');
  const [note, setNote]             = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    try {
      await onSubmit(status, note.trim() || undefined);
      setOpen(false);
      setNote('');
      setStatus('reviewed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="gap-2 h-9"
          aria-label="Mark invoice as reviewed"
        >
          <MessageSquare className="w-4 h-4" />
          Oznacz jak zweryfikowane
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Prześlij recenzję</DialogTitle>
          <DialogDescription>Zapisz recenzję dla tej faktury.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="review-status">Decyzja</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="review-status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="reviewed">Zweryfikowana</SelectItem>
                <SelectItem value="approved">Zatwierdzona</SelectItem>
                <SelectItem value="flagged_for_follow_up">Oznaczona do weryfikacji</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-note">Notatka (opcjonalnie)</Label>
            <Textarea
              id="review-note"
              placeholder="Add context, observations, or follow-up actions…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Anuluj</Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit Review'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Flag Card ────────────────────────────────────────────────────────────────

function FlagCard({
  flag,
  onUpdateStatus,
  updating,
}: {
  flag: InvoiceFlag;
  onUpdateStatus: (
    flagId: string,
    status: 'acknowledged' | 'dismissed' | 'open' | 'escalated'
  ) => Promise<void>;
  updating: string | null;
}) {
  const [expanded, setExpanded] = useState(flag.status === 'open' || flag.status === 'escalated');
  const isUpdating = updating === flag.id;

  const containerStyle = cn(
    'rounded-lg border transition-colors duration-200',
    flag.status === 'escalated'
      ? 'border-red-300 bg-red-50 dark:border-red-700/50 dark:bg-red-950/20'
      : flag.status === 'open'
      ? 'border-amber-200 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-950/20'
      : flag.status === 'dismissed'
      ? 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/30 opacity-60'
      : 'border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-950/20'
  );

  return (
    <div className={containerStyle} role="listitem">
      <button
        className="w-full flex items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-label={`${FLAG_STATUS_LABEL[flag.status] ?? flag.status} flaga: ${flag.message}`}
      >
        <FlagStatusIcon status={flag.status} />
        <SeverityBadge severity={flag.severity} />
        <span className="text-sm font-medium text-slate-800 dark:text-slate-200 flex-1 min-w-0 truncate">
          {flag.message}
        </span>
        <span className="text-xs text-slate-400 hidden sm:block flex-shrink-0">{fmtFlagDate(flag.created_at)}</span>
        {expanded
          ? <ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" />
          : <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
        }
      </button>

      {expanded && (
        <div className="px-4 pb-4 border-t border-inherit pt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div>
              <span className="font-medium text-slate-600 dark:text-slate-300">Rodzaj: </span>
              {FLAG_TYPE_LABEL[flag.type] ?? flag.type.replace(/_/g, ' ')}
            </div>
            <div>
              <span className="font-medium text-slate-600 dark:text-slate-300">Status: </span>
              {FLAG_STATUS_LABEL[flag.status] ?? flag.status}
            </div>
            <div>
              <span className="font-medium text-slate-600 dark:text-slate-300">Utworzono: </span>
              {fmtFlagDate(flag.created_at)}
            </div>
            {flag.acknowledged_at && (
              <div>
                <span className="font-medium text-slate-600 dark:text-slate-300">Czynności: </span>
                {fmtFlagDate(flag.acknowledged_at)}
              </div>
            )}
          </div>

          {flag.comment && (
            <div className="text-xs bg-white dark:bg-slate-900 rounded-md px-3 py-2 border border-slate-200 dark:border-slate-700">
              <span className="font-medium text-slate-600 dark:text-slate-300">Komentarz: </span>
              <span className="text-slate-500 dark:text-slate-400 italic">{flag.comment}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Flag actions">
            {flag.status !== 'acknowledged' && (
              <Button
                size="sm" variant="outline" disabled={isUpdating}
                className="h-7 text-xs gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                onClick={() => onUpdateStatus(flag.id, 'acknowledged')}
                aria-label="Acknowledge this flag"
              >
                <Check className="w-3 h-3" />Uznano
              </Button>
            )}
            {flag.status !== 'escalated' && flag.status !== 'dismissed' && (
              <Button
                size="sm" variant="outline" disabled={isUpdating}
                className="h-7 text-xs gap-1.5 border-red-300 text-red-700 hover:bg-red-50 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-950/30"
                onClick={() => onUpdateStatus(flag.id, 'escalated')}
                aria-label="Escalate this flag"
              >
                <ChevronsUp className="w-3 h-3" />Eskaluj
              </Button>
            )}
            {flag.status !== 'dismissed' && (
              <Button
                size="sm" variant="outline" disabled={isUpdating}
                className="h-7 text-xs gap-1.5 border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700"
                onClick={() => onUpdateStatus(flag.id, 'dismissed')}
                aria-label="Dismiss this flag"
              >
                <X className="w-3 h-3" />Odrzuć
              </Button>
            )}
            {flag.status !== 'open' && (
              <Button
                size="sm" variant="ghost" disabled={isUpdating}
                className="h-7 text-xs gap-1.5 text-amber-600 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-950/50"
                onClick={() => onUpdateStatus(flag.id, 'open')}
                aria-label="Reopen this flag"
              >
                <RefreshCw className="w-3 h-3" />Otwórz ponownie
              </Button>
            )}
            {isUpdating && <RefreshCw className="w-3.5 h-3.5 text-slate-400 animate-spin" />}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Audit Log Panel ──────────────────────────────────────────────────────────

const ACTION_LABELS: Record<string, string> = {
  invoice_view:      'Viewed invoice',
  invoice_download:  'Downloaded file',
  flag_created:      'Added flag',
  flag_acknowledged: 'Acknowledged flag',
  flag_dismissed:    'Dismissed flag',
  flag_escalated:    'Escalated flag',
  flag_reopened:     'Reopened flag',
  invoice_reviewed:  'Submitted review',
};

function AuditLogPanel({ invoiceId }: { invoiceId: string }) {
  const { data, isLoading, error } = useInvoiceAuditLog(invoiceId);
  const [open, setOpen] = useState(false);

  if (error) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        <CollapsibleTrigger asChild>
          <button className="w-full flex items-center justify-between px-6 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-t-xl">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Ścieżka audytu
              </span>
              {data && data.length > 0 && (
                <Badge className="text-xs bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-0">
                  {data.length}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Lock className="w-3 h-3" aria-hidden="true" />
              Musisz być Administratorem
              {open
                ? <ChevronDown className="w-4 h-4 ml-1" />
                : <ChevronRight className="w-4 h-4 ml-1" />
              }
            </div>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t border-slate-100 dark:border-slate-800 px-4 pb-4">
            {isLoading ? (
              <div className="space-y-2 pt-3">
                {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-md" />)}
              </div>
            ) : !data || data.length === 0 ? (
              <div className="text-center py-6 text-slate-400 text-sm">
                Nie znaleziono wpisów.
              </div>
            ) : (
              <ol className="mt-3 space-y-0" aria-label="Audit log entries">
                {data.map((entry: AuditLogEntry, idx: number) => (
                  <li key={entry.id} className="flex gap-3 relative">
                    {idx < data.length - 1 && (
                      <div className="absolute left-3 top-6 bottom-0 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                    )}
                    <div
                      className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center flex-shrink-0 mt-1.5 relative z-10"
                      aria-hidden="true"
                    >
                      <ClipboardList className="w-3 h-3 text-slate-400" />
                    </div>
                    <div className="pb-4 min-w-0 flex-1">
                      <p className="text-sm text-slate-700 dark:text-slate-300 font-medium leading-tight">
                        {ACTION_LABELS[entry.action] ?? entry.action.replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        {fmtDateTime(entry.created_at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

// ─── Vendor summary card ──────────────────────────────────────────────────────

function VendorSummaryCard({ vendorId }: { vendorId: string }) {
  const { data, isLoading } = useVendorSummary(vendorId);

  if (isLoading) {
    return (
      <Card className="border-slate-200 dark:border-slate-700">
        <CardHeader className="pb-3"><Skeleton className="h-5 w-28" /></CardHeader>
        <CardContent className="space-y-2">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-4 w-full" />)}
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const { vendor, stats, recent_invoices = [] } = data;
  const statusColors: Record<string, string> = {
    active:       'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    inactive:     'bg-slate-100   text-slate-600   dark:bg-slate-800      dark:text-slate-400',
    under_review: 'bg-amber-100   text-amber-700   dark:bg-amber-900/30   dark:text-amber-400',
  };

  return (
    <Card className="border-slate-200 dark:border-slate-700">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-500" />
            {vendor.name}
          </CardTitle>
          <Badge className={cn('text-xs capitalize', statusColors[vendor.status] ?? '')}>
            {vendor.status.replace(/_/g, ' ')}
          </Badge>
        </div>
        {vendor.category && (
          <CardDescription className="text-xs">{vendor.category}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="text-center p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">{stats.total_invoices}</p>
            <p className="text-xs text-slate-500">Liczba faktur</p>
          </div>
          <div className="text-center p-2.5 rounded-lg bg-red-50 dark:bg-red-950/20">
            <p className="text-lg font-bold text-red-600 dark:text-red-400 tabular-nums">{stats.high_risk_count}</p>
            <p className="text-xs text-slate-500">Wysokie ryzyko</p>
          </div>
        </div>

        {vendor.contact_email && (
          <div className="text-xs text-slate-500">
            <span className="font-medium text-slate-600 dark:text-slate-400">Email: </span>
            <a href={`mailto:${vendor.contact_email}`} className="text-blue-600 hover:underline dark:text-blue-400">
              {vendor.contact_email}
            </a>
          </div>
        )}

        {recent_invoices.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Ostatnie faktury</p>
            <div className="space-y-1">
              {recent_invoices.map((inv) => (
                <Link
                  key={inv.id}
                  href={`/invoice/${inv.id}`}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group"
                >
                  <span className="text-xs text-slate-600 dark:text-slate-400 truncate group-hover:text-slate-900 dark:group-hover:text-slate-100">
                    {inv.invoice_number ?? 'No number'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <RiskBadge level={inv.overall_risk} />
                    <ExternalLink className="w-3 h-3 text-slate-300 group-hover:text-slate-500" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        <Link href={`/vendors/${vendorId}`}>
          <Button
            variant="outline" size="sm"
            className="w-full h-8 text-xs gap-1.5 mt-1"
            aria-label="Open full vendor profile"
          >
            <ExternalLink className="w-3 h-3" />
            Otwórz profil dostawcy
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}

// ─── Skeleton screens ─────────────────────────────────────────────────────────

function LeftPanelSkeleton() {
  return (
    <div className="space-y-5">
      <Card className="border-slate-200 dark:border-slate-700">
        <CardHeader className="pb-3"><Skeleton className="h-5 w-40" /></CardHeader>
        <CardContent>
          {[...Array(7)].map((_, i) => (
            <div key={i} className="flex justify-between py-2.5 border-b last:border-0 border-slate-100 dark:border-slate-800">
              <Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-32" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card className="border-slate-200 dark:border-slate-700">
        <CardContent className="pt-5 space-y-2">
          <Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

function RightPanelSkeleton() {
  return (
    <div className="space-y-5">
      <Card className="border-slate-200 dark:border-slate-700">
        <CardHeader className="pb-3"><Skeleton className="h-5 w-32" /></CardHeader>
        <CardContent className="space-y-3">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const {
    data, error, isLoading,
    updateFlag, addFlag, addReview, getDownloadUrl, deleteInvoice, recheckWhiteList,
  } = useInvoiceDetail(id ?? null);

  const [updatingFlag, setUpdatingFlag]         = useState<string | null>(null);
  const [downloading, setDownloading]           = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting]                 = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen]     = useState(false);
  const [hoveredBBox, setHoveredBBox]           = useState<BBox | null>(null);
  const [hoveredPage, setHoveredPage]           = useState<number | null>(null);
  const { data: userRoleData }                  = useUserRole();
  const [toast, setToast]               = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [wlRechecking, setWlRechecking]         = useState(false);

  useEffect(() => {
    function handleMessage(e: MessageEvent) {
      if (e.data?.action === 'close-pdf-preview') {
        setPdfPreviewOpen(false);
      }
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  function showToast(message: string, type: 'success' | 'error' = 'success') {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }

  async function handleUpdateFlag(
    flagId: string,
    status: 'acknowledged' | 'dismissed' | 'open' | 'escalated'
  ) {
    setUpdatingFlag(flagId);
    try {
      await updateFlag(flagId, status);
      showToast(`Flag ${status}`, 'success');
    } catch {
      showToast('Failed to update flag', 'error');
    } finally {
      setUpdatingFlag(null);
    }
  }

  async function handleAddFlag(payload: {
    type: string;
    severity: InvoiceFlag['severity'];
    message: string;
  }) {
    await addFlag(payload);
    showToast('Flag added', 'success');
  }

  async function handleDownload() {
    setDownloading(true);
    try {
      const url = await getDownloadUrl();
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Pobranie pliku nie powiodło się.', 'error');
    } finally {
      setDownloading(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteInvoice();
      setDeleteDialogOpen(false);
      showToast('Faktura usunięta.', 'success');
      setTimeout(() => router.push('/invoice'), 800);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Nie udało się usunąć faktury', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleReview(status: string, note?: string) {
    await addReview(status as 'reviewed' | 'approved' | 'flagged_for_follow_up', note);
    showToast('Review submitted', 'success');
  }

  async function handleWhiteListRecheck() {
    setWlRechecking(true);
    try {
      const result = await recheckWhiteList();
      if (result.status === 'VALID') {
        showToast('Bank account verified on White List', 'success');
      } else if (result.status === 'ERROR') {
        showToast('White List verification unavailable', 'error');
      } else {
        showToast('Bank account not verified on White List', 'error');
      }
    } catch {
      showToast('White List recheck failed', 'error');
    } finally {
      setWlRechecking(false);
    }
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
        <AlertTriangle className="w-12 h-12 text-red-400" aria-hidden="true" />
        <div>
          <p className="text-lg font-semibold text-slate-800 dark:text-slate-100">Nie znaleziono faktury</p>
          <p className="text-sm text-slate-500 mt-1">{error.message}</p>
        </div>
        <Button variant="outline" onClick={() => router.push('/invoice')} className="gap-2">
          <ArrowLeft className="w-4 h-4" />
          Powrót do Faktury
        </Button>
      </div>
    );
  }

  const invoice       = data?.invoice;
  const company       = data?.company ?? null;
  const flags         = data?.flags ?? [];
  const reviews       = data?.reviews ?? [];
  const vendor        = data?.vendor;
  const escalated     = flags.filter((f) => f.status === 'escalated');
  const openFlags     = flags.filter((f) => f.status === 'open');
  const resolvedFlags = flags.filter((f) => f.status !== 'open' && f.status !== 'escalated');
  const latestReview  = reviews[0] ?? null;

  const reviewStatusIcon: Record<string, React.ReactNode> = {
    reviewed:              <CheckCircle className="w-4 h-4 text-blue-500" />,
    approved:              <CheckCircle className="w-4 h-4 text-emerald-500" />,
    flagged_for_follow_up: <Flag className="w-4 h-4 text-amber-500" />,
  };

  return (
    <TooltipProvider>
      <div className="min-h-full bg-slate-50 dark:bg-slate-950">

        {/* Toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              'fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-sm font-medium',
              toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
            )}
          >
            {toast.type === 'success'
              ? <Check className="w-4 h-4" aria-hidden="true" />
              : <AlertTriangle className="w-4 h-4" aria-hidden="true" />}
            {toast.message}
          </div>
        )}

        {/* ── Page header ──────────────────────────────────────────────────── */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="max-w-6xl mx-auto">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 mb-3">
              <Button
                variant="ghost" size="sm"
                className="gap-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 h-8 px-2"
                onClick={() => router.back()}
                aria-label="Go back"
              >
                <ArrowLeft className="w-4 h-4" />
                Cofnij
              </Button>
              <Separator orientation="vertical" className="h-4" />
              <Link
                href="/invoice"
                className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              >
                Faktury
              </Link>
              <ChevronRight className="w-3 h-3 text-slate-300" aria-hidden="true" />
              <span className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate max-w-xs">
                {invoice?.invoice_number ?? id}
              </span>
            </nav>

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0"
                  aria-hidden="true"
                >
                  <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="min-w-0">
                  {isLoading ? (
                    <><Skeleton className="h-6 w-48 mb-1" /><Skeleton className="h-4 w-32" /></>
                  ) : (
                    <>
                      <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                        {invoice?.invoice_number ?? 'Invoice Detail'}
                      </h1>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <RiskBadge level={invoice?.overall_risk} />
                        {latestReview && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 cursor-default">
                                {reviewStatusIcon[latestReview.status]}
                                <span className="capitalize">{latestReview.status.replace(/_/g, ' ')}</span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              Ostatnio przeglądane {fmt(latestReview.created_at)}
                              {latestReview.note && ` · "${latestReview.note}"`}
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {escalated.length > 0 && (
                          <Badge className="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 border-red-200 dark:border-red-800 text-xs gap-1">
                            <ChevronsUp className="w-3 h-3" aria-hidden="true" />
                            {escalated.length} eskalacje
                          </Badge>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {!isLoading && (
                <div className="flex items-center gap-2 flex-wrap" role="toolbar" aria-label="Invoice actions">
                  <ReviewDialog onSubmit={handleReview} />
                  {invoice?.raw_file_url && (
                    <Button
                      size="sm"
                      className="gap-2 h-9 bg-blue-600 hover:bg-blue-700 text-white"
                      onClick={handleDownload}
                      disabled={downloading}
                      aria-label="Download invoice XML file"
                    >
                      {downloading
                        ? <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                        : <Download className="w-4 h-4" aria-hidden="true" />}
                      Pobierz XML
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2 h-9"
                    onClick={() => setPdfPreviewOpen(true)}
                    aria-label="Preview invoice as PDF"
                  >
                    <Eye className="w-4 h-4" aria-hidden="true" />
                    Podgląd PDF
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2 h-9"
                    onClick={() => window.open(`/api/invoices/${id}/pdf?print=1`, '_blank', 'noopener')}
                    aria-label="Download invoice as PDF"
                  >
                    <FileDown className="w-4 h-4" aria-hidden="true" />
                    Pobierz PDF
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2 h-9 border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/20"
                    onClick={() => setDeleteDialogOpen(true)}
                    aria-label="Delete this invoice"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Usuń
                  </Button>
                </div>
              )}

              {/* ── PDF preview modal ─────────────────────────────────────── */}
              <Dialog open={pdfPreviewOpen} onOpenChange={setPdfPreviewOpen}>
                <DialogContent className="max-w-5xl w-full h-[90vh] flex flex-col p-0 gap-0">
                  <DialogHeader className="px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
                    <div className="flex items-center justify-between">
                      <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
                        <Eye className="w-4 h-4 text-slate-500" aria-hidden="true" />
                        Podgląd faktury — {invoice?.invoice_number ?? id}
                      </DialogTitle>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 h-8 text-xs"
                        onClick={() => window.open(`/api/invoices/${id}/pdf?print=1`, '_blank', 'noopener')}
                        aria-label="Open in new tab for printing"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        Otwórz & Drukuj
                      </Button>
                    </div>
                    <DialogDescription className="sr-only">
                      Podgląd faktury gotowej do druku
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex-1 min-h-0 relative">
                    {pdfPreviewOpen && (
                      <>
                        <iframe
                          src={`/api/invoices/${id}/pdf`}
                          className="w-full h-full border-0 rounded-b-lg"
                          title={`Invoice ${invoice?.invoice_number ?? id} preview`}
                          sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                        />
                        {hoveredBBox && (
                          <div
                            className="absolute pointer-events-none border-2 border-blue-500 bg-blue-500/10 rounded transition-all duration-150 z-10"
                            style={{
                              left: `${hoveredBBox.x * 100}%`,
                              top: `${hoveredBBox.y * 100}%`,
                              width: `${hoveredBBox.width * 100}%`,
                              height: `${hoveredBBox.height * 100}%`,
                            }}
                          />
                        )}
                      </>
                    )}
                  </div>
                </DialogContent>
              </Dialog>

              {/* ── Delete confirmation dialog ─────────────────────────────── */}
              <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
                      <Trash2 className="w-5 h-5" aria-hidden="true" />
                      Usuń Fakturę
                    </DialogTitle>
                    <DialogDescription className="text-slate-600 dark:text-slate-400">
                     Czy na pewno chcesz usunąć fakturę?{' '}
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {invoice?.invoice_number ?? id}
                      </span>
                      ? Tej czynności nie można cofnąć. Wszystkie powiązane flagi ryzyka również zostaną usunięte..
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter className="gap-2 sm:gap-0">
                    <Button
                      variant="outline"
                      onClick={() => setDeleteDialogOpen(false)}
                      disabled={deleting}
                    >
                      Anuluj
                    </Button>
                    <Button
                      className="gap-2 bg-red-600 hover:bg-red-700 text-white"
                      onClick={handleDelete}
                      disabled={deleting}
                    >
                      {deleting
                        ? <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                        : <Trash2 className="w-4 h-4" aria-hidden="true" />}
                      {deleting ? 'Deleting…' : 'Delete Invoice'}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </div>

        {/* ── Body ─────────────────────────────────────────────────────────── */}
        <div className="max-w-6xl mx-auto px-6 py-6">

          {/* White List warning banner */}
          {!isLoading && (invoice?.white_list_status === 'INVALID' || invoice?.white_list_status === 'NOT_FOUND') && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/30 px-5 py-4"
            >
              <div className="flex items-start gap-3">
                <ShieldX className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-red-800 dark:text-red-300 uppercase tracking-wide">
                    Ostrzeżenie
                  </p>
                  <p className="text-sm text-red-700 dark:text-red-400 mt-1">
                    {invoice?.white_list_status === 'INVALID'
                      ? 'Rachunku bankowego wskazanego na niniejszej fakturze nie udało się zweryfikować w polskim wykazie podatników VAT.'
                      : 'Dostawcy nie znaleziono na białej liście podatników VAT. Rachunku bankowego nie można zweryfikować.'}
                  </p>
                  <div className="mt-2 text-xs text-red-600 dark:text-red-500 space-y-0.5">
                    <p><span className="font-semibold">Numer konta:</span> {formatIBAN(invoice?.white_list_bank_account ?? invoice?.bank_account_number ?? invoice?.bank_account) ?? '—'}</p>
                    <p><span className="font-semibold">Dostawca:</span> {vendor?.name ?? invoice?.seller_nip ?? '—'}</p>
                  </div>
                  <p className="text-xs text-red-600 dark:text-red-500 mt-2 italic">
                    Zweryfikuj przed dokonaniem płatności.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Summary stats */}
          {!isLoading && flags.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6" aria-label="Flag summary statistics">
              {[
                { label: 'Total Flags',  value: flags.length,                                             color: 'text-slate-900 dark:text-slate-100' },
                { label: 'Open',         value: openFlags.length,                                         color: 'text-amber-600 dark:text-amber-400' },
                { label: 'Escalated',    value: escalated.length,                                         color: 'text-red-600 dark:text-red-400' },
                { label: 'Acknowledged', value: flags.filter((f) => f.status === 'acknowledged').length,  color: 'text-emerald-600 dark:text-emerald-400' },
              ].map(({ label, value, color }) => (
                <div key={label} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-center">
                  <p className={cn('text-2xl font-bold tabular-nums', color)}>{value}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{label}</p>
                </div>
              ))}
            </div>
          )}

          {/* Two-column layout */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">

            {/* ── LEFT ─────────────────────────────────────────────────────── */}
            <div className="lg:col-span-2 space-y-5">
              {isLoading ? (
                <LeftPanelSkeleton />
              ) : (
                <>
                  {/* Invoice metadata */}
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-1">
                      <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                        Dane Faktury
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100 dark:divide-slate-800">
                      <MetaRow label="Numer faktury"  value={invoice?.invoice_number} />
                      <MetaRow label="Dostawca"       value={vendor?.name ?? '—'} />
                      <MetaRow label="NIP dostawcy" value={invoice?.seller_nip ?? company?.nip ?? null} mono />
                      <MetaRow
                        label="Kwota"
                        value={
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {fmtCurrency(invoice?.amount ?? null, invoice?.currency ?? 'PLN')}
                          </span>
                        }
                      />
                      {invoice?.tax_amount != null && (
                        <MetaRow label="Podatek"  value={fmtCurrency(invoice.tax_amount, invoice.currency ?? 'PLN')} />
                      )}
                      <MetaRow label="Waluta"     value={invoice?.currency ?? '—'} />
                      <MetaRow label="Data faktury" value={fmt(invoice?.invoice_date)} />
                      <MetaRow label="Data wystawienia"   value={fmt(invoice?.issue_date)} />
                      <MetaRow label="Termin płattności"     value={fmt(invoice?.due_date)} />
                      <MetaRow label="Ryzyko"   value={<RiskBadge level={invoice?.overall_risk} />} />
                      <MetaRow label="Nazwa banku" value={invoice?.bank_name ?? null} />
                      <MetaRow label="Numer konta z faktury" value={formatIBAN(invoice?.bank_account_number ?? invoice?.bank_account ?? null)} mono />
                    </CardContent>
                  </Card>

                  {invoice?.id && <RiskFindingsCard invoiceId={invoice.id} />}

                  {/* White List verification */}
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-1">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                          Biała Lista VAT
                        </CardTitle>
                        <div className="flex items-center gap-2">
                          <WhiteListIcon status={invoice?.white_list_status ?? null} />
                          <WhiteListBadge status={invoice?.white_list_status ?? null} />
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100 dark:divide-slate-800">
                      <MetaRow label="Status" value={
                        invoice?.white_list_status === 'VALID'
                          ? 'Sprawdzono na Białej Liście VAT'
                          : invoice?.white_list_status === 'INVALID'
                          ? 'Brak konta na Białej Liście VAT'
                          : invoice?.white_list_status === 'NOT_FOUND'
                          ? 'Dostawca nie znaleziony'
                          : invoice?.white_list_status === 'ERROR'
                          ? 'Weryfikacja niedostępna'
                          : 'Nie sprawdzano'
                      } />
                      <MetaRow label="Data weryfikacji" value={fmt(invoice?.white_list_verified_at)} />
                      <MetaRow label="Zweryfikowana firma" value={invoice?.white_list_company_name ?? null} />
                      <MetaRow label="Zweryfikowany NIP" value={invoice?.white_list_tax_id ?? null} mono />
                      <MetaRow label="Zweryfikowane konto" value={formatIBAN(invoice?.white_list_bank_account ?? null)} mono />
                      {invoice?.white_list_message && (
                        <MetaRow label="Wiadomość" value={invoice.white_list_message} />
                      )}
                      <div className="pt-3">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full gap-2 h-9"
                          onClick={handleWhiteListRecheck}
                          disabled={wlRechecking}
                        >
                          {wlRechecking
                            ? <RefreshCw className="w-4 h-4 animate-spin" />
                            : <ShieldCheck className="w-4 h-4" />}
                          Sprawdź ponownie Białą Listę
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Source & metadata footer */}
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-1">
                      <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                        Żródło & Metadata
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100 dark:divide-slate-800">
                      <MetaRow label="Created At"  value={fmtDateTime(invoice?.created_at)} />
                      <MetaRow label="Session ID"  value={invoice?.upload_session_id} mono />
                      {invoice?.raw_file_url && (
                        <div className="flex items-start justify-between gap-4 py-2.5">
                          <span className="text-sm text-slate-500 dark:text-slate-400 flex-shrink-0 w-36">Plik</span>
                          <Button
                            variant="ghost" size="sm"
                            className="h-7 text-xs gap-1.5 text-blue-600 dark:text-blue-400 px-0 hover:bg-transparent hover:underline"
                            onClick={handleDownload}
                            disabled={downloading}
                            aria-label="Download raw invoice file"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Pobierz
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Quick actions */}
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-1">
                      <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                        Quick Actions
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-2">
                      <ReviewDialog onSubmit={handleReview} />
                      {invoice?.raw_file_url && (
                        <Button
                          variant="outline" size="sm"
                          className="w-full justify-start gap-2 h-9 text-sm"
                          onClick={handleDownload}
                          disabled={downloading}
                        >
                          {downloading
                            ? <RefreshCw className="w-4 h-4 animate-spin" />
                            : <Download className="w-4 h-4" />}
                          Pobierz XML
                        </Button>
                      )}
                      {vendor?.id && (
                        <Link href={`/vendors/${vendor.id}`}>
                          <Button
                            variant="outline" size="sm"
                            className="w-full justify-start gap-2 h-9 text-sm"
                          >
                            <Building2 className="w-4 h-4" />
                            Otwórz profil dostawcy
                          </Button>
                        </Link>
                      )}
                    </CardContent>
                  </Card>

                  {/* Review history */}
                  {reviews.length > 0 && (
                    <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <CardHeader className="pb-1">
                        <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                          Historia recenzji
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2 pt-2">
                        {reviews.map((review) => (
                          <div
                            key={review.id}
                            className={cn(
                              'rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-1 transition-opacity',
                              review.id.startsWith('optimistic-') && 'opacity-60'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                {reviewStatusIcon[review.status]}
                                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 capitalize">
                                  {review.status.replace(/_/g, ' ')}
                                </span>
                              </div>
                              <span className="text-xs text-slate-400">{fmt(review.created_at)}</span>
                            </div>
                            {review.note && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                                &ldquo;{review.note}&rdquo;
                              </p>
                            )}
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  )}
                </>
              )}
            </div>

            {/* ── RIGHT ────────────────────────────────────────────────────── */}
            <div className="lg:col-span-3 space-y-5">
              {isLoading ? (
                <RightPanelSkeleton />
              ) : (
                <>
                  {/* PDF Preview + Items + Charges tabs */}
                  <InvoicePdfPreviewCard
                    invoiceId={id}
                    invoiceNumber={invoice?.invoice_number}
                    hasRawFile={!!invoice?.raw_file_url}
                    userRole={userRoleData?.role ?? null}
                    onHoverItem={(bbox, pageNum) => {
                      setHoveredBBox(bbox);
                      setHoveredPage(pageNum);
                    }}
                    onHoverCharge={(bbox, pageNum) => {
                      setHoveredBBox(bbox);
                      setHoveredPage(pageNum);
                    }}
                    onDownload={handleDownload}
                    downloading={downloading}
                  />

                  {/* Risk flags */}
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Shield className="w-4 h-4 text-slate-500" aria-hidden="true" />
                          Flagi ryzyka
                          {openFlags.length > 0 && (
                            <Badge className="ml-1 bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800 text-xs">
                              {openFlags.length} open
                            </Badge>
                          )}
                          {escalated.length > 0 && (
                            <Badge className="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 border-red-200 dark:border-red-800 text-xs gap-1">
                              <ChevronsUp className="w-3 h-3" aria-hidden="true" />
                              {escalated.length}
                            </Badge>
                          )}
                        </CardTitle>
                        <AddFlagDialog onAdd={handleAddFlag} />
                      </div>
                    </CardHeader>
                    <CardContent>
                      {flags.length === 0 ? (
                        <div className="text-center py-8 text-slate-400">
                          <CheckCircle className="w-10 h-10 mx-auto mb-2 text-emerald-400" aria-hidden="true" />
                          <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">Brak ryzyk</p>
                          <p className="text-xs mt-1">Ta faktura przeszła wszystkie automatyczne kontrole ryzyka.</p>
                        </div>
                      ) : (
                        <div className="space-y-2" role="list" aria-label="Risk flags">
                          {escalated.length > 0 && (
                            <>
                              <p className="text-xs font-semibold text-red-600 uppercase tracking-wider mb-2">
                                Eskalowane ({escalated.length})
                              </p>
                              {escalated.map((flag) => (
                                <FlagCard key={flag.id} flag={flag} onUpdateStatus={handleUpdateFlag} updating={updatingFlag} />
                              ))}
                            </>
                          )}
                          {openFlags.length > 0 && (
                            <>
                              <p className={cn('text-xs font-semibold text-amber-600 uppercase tracking-wider mb-2', escalated.length > 0 && 'mt-4')}>
                                Otwórz ({openFlags.length})
                              </p>
                              {openFlags.map((flag) => (
                                <FlagCard key={flag.id} flag={flag} onUpdateStatus={handleUpdateFlag} updating={updatingFlag} />
                              ))}
                            </>
                          )}
                          {resolvedFlags.length > 0 && (
                            <Collapsible>
                              <CollapsibleTrigger className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider mt-4 mb-2 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
                                <ChevronRight className="w-3.5 h-3.5" />
                                Wyjaśnione ({resolvedFlags.length})
                              </CollapsibleTrigger>
                              <CollapsibleContent className="space-y-2">
                                {resolvedFlags.map((flag) => (
                                  <FlagCard key={flag.id} flag={flag} onUpdateStatus={handleUpdateFlag} updating={updatingFlag} />
                                ))}
                              </CollapsibleContent>
                            </Collapsible>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Vendor summary */}
                  {vendor ? (
                    <VendorSummaryCard vendorId={vendor.id} />
                  ) : invoice?.seller_nip ? (
                    <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <CardHeader className="pb-1">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-slate-500" />
                          Dostawca
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 py-2">
                          <Info className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                          <span>
                            Nie znaleziono profilu dostawcy dla NIP{' '}
                            <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">
                              {invoice.seller_nip}
                            </code>
                          </span>
                        </div>
                        <Link href="/vendors">
                          <Button variant="outline" size="sm" className="w-full mt-2 gap-2 h-8 text-xs">
                            <Plus className="w-3.5 h-3.5" />
                            Utwórz profil dostawcy
                          </Button>
                        </Link>
                      </CardContent>
                    </Card>
                  ) : null}

                  {/* Audit log — visible only to admin/owner (RPC returns empty for members) */}
                  {invoice?.id && <AuditLogPanel invoiceId={invoice.id} />}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
