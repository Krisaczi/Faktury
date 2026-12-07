/*
# Allow PDF, CSV and ZIP uploads to the invoices storage bucket

1. Summary
   Uploads of PDF invoices fail with 400 Bad Request because the `invoices`
   storage bucket restricts `allowed_mime_types` to XML types only
   (application/xml, text/xml, application/octet-stream). The app UI accepts
   csv, pdf, zip and xml files (50 MB limit in the UI), but storage rejects
   anything not on the MIME allowlist before RLS is even evaluated.

2. Changes
   - Update the `invoices` bucket: extend `allowed_mime_types` to include
     PDF, CSV and ZIP alongside XML, and raise `file_size_limit` to 50 MB
     to match the app-side limit.
   - No schema, table, or policy changes. RLS policies on storage.objects
     are untouched and continue to scope access to the caller's company.

3. Security
   - The bucket remains private (public = false); files are only served via
     short-lived signed URLs.
   - The MIME allowlist still blocks arbitrary file types (e.g. HTML/SVG
     that could be used for hosted-content attacks).
*/

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'text/csv',
  'application/csv',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
  'application/xml',
  'text/xml',
  'application/octet-stream'
]::text[],
file_size_limit = 52428800
WHERE name = 'invoices';
