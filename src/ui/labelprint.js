// Print a label: opens a small window with the label text in a bordered box and the browser's print dialog.
import { toast } from './toast.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function printLabel(text) {
  const w = window.open('', '_blank', 'width=460,height=360');
  if (!w) { toast('Allow pop-ups to print labels.'); return; }
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Label</title>
<style>@page{margin:8mm} body{margin:12px;font:14px/1.45 system-ui,sans-serif} pre{font:inherit;white-space:pre-wrap;border:2px solid #000;border-radius:6px;padding:10px;max-width:400px}
pre::first-line{font-size:18px;font-weight:700}</style><pre>${esc(text)}</pre>
<script>window.onload=function(){setTimeout(function(){window.print()},100)}<\/script>`);
  w.document.close();
}
