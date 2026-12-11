import { redirect } from 'next/navigation';

export default function PrinterTemplateRedirectPage() {
  redirect('/admin/settings/printers');
}
