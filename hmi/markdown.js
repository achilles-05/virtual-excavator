// Shows the Markdown files of docs/ as web pages. Knows only what those files use: headings, lists, checkboxes,
// tables, code, pictures, links and bold text.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');

// Links between the files work on GitHub as they are. On this page they become docs.html#file/section.
function href(url, page) {
  if (/^https?:/.test(url)) return `href="${url}" target="_blank" rel="noopener"`;
  const m = /^(?:([\w-]+)\.md)?(?:#(.+))?$/.exec(url);
  return m ? `href="#${m[1] || page}${m[2] ? `/${m[2]}` : ''}"` : `href="docs/${url}"`;
}
function inline(s, page) {
  const code = [];
  return esc(s).replace(/`([^`]+)`/g, (_, c) => `\u0001${code.push(c) - 1}\u0001`)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<a href="docs/${src}" target="_blank" title="Open full size"><img src="docs/${src}" alt="${alt}"></a>`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, url) => `<a ${href(url, page)}>${t}</a>`)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\u0001(\d+)\u0001/g, (_, k) => `<code>${code[k]}</code>`);
}

export function render(text, page) {
  const lines = text.replace(/\r/g, '').split('\n'), out = [], sections = [], md = (s) => inline(s, page);
  for (let i = 0; i < lines.length;) {
    const l = lines[i]; let m;
    const take = (re) => { const a = []; while (i < lines.length && re.test(lines[i])) a.push(lines[i++]); return a; };
    if (!l.trim() || /^<!--.*-->$/.test(l)) i++;
    else if ((m = /^(#{1,3}) (.+)$/.exec(l))) {
      const id = slug(m[2]), h = m[1].length; if (h === 2) sections.push({ id, name: m[2] });
      out.push(`<h${h} id="${id}">${md(m[2])}</h${h}>`); i++;
    } else if (l.startsWith('```')) { i++; const a = take(/^(?!```)/); i++; out.push(`<pre><code>${esc(a.join('\n'))}</code></pre>`); }
    else if (l.startsWith('|')) {
      const [head, , ...rows] = take(/^\|/).map((r) => r.slice(1, -1).split('|').map((c) => md(c.trim())));
      const tr = (r, t) => `<tr>${r.map((c) => `<${t}>${c}</${t}>`).join('')}</tr>`;
      out.push(`<div class="table"><table>${head.some(Boolean) ? `<thead>${tr(head, 'th')}</thead>` : ''}<tbody>${rows.map((r) => tr(r, 'td')).join('')}</tbody></table></div>`);
    } else if (/^(- |\d+\. )/.test(l)) {
      const ol = /^\d/.test(l), a = take(ol ? /^\d+\. / : /^- /).map((x) => x.replace(/^(- |\d+\. )/, '')), box = a[0].startsWith('[ ] ');
      out.push(`<${ol ? 'ol' : 'ul'}${box ? ' class="tick"' : ''}>${a.map((x) => (box ? `<li><label><input type="checkbox"><span>${md(x.slice(4))}</span></label></li>` : `<li>${md(x)}</li>`)).join('')}</${ol ? 'ol' : 'ul'}>`);
    } else if (/^!\[[^\]]*\]\([^)]*\)$/.test(l)) { out.push(`<figure>${md(l)}</figure>`); i++; }
    else out.push(`<p>${md(take(/^(?!#|\||- |\d+\. |```|<!--|\s*$)/).join(' '))}</p>`);
  }
  return { html: out.join('\n'), sections };
}
