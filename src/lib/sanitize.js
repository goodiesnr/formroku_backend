import { FilterXSS } from 'xss';

// Replaces DOMPurify + jsdom, which can't run on Workers. Same allow-list.
const filter = new FilterXSS({
  whiteList: { b: [], i: [], em: [], strong: [], a: ['href'], p: [] },
  stripIgnoreTag: true,
  stripIgnoreTagBody: ['script', 'style'],
});

export const sanitize = (dirty) => filter.process(String(dirty ?? ''));

export const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
