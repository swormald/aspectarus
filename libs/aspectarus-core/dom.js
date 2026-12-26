// Builds page elements. Text always goes in as text, never as HTML.

export function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Shows any value from a record. Only web addresses become links.
export function valueNode(value) {
  if (Array.isArray(value)) return element('ul', {}, ...value.map(item => element('li', {}, valueNode(item))));
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object' && value) {
    const { url, kind, ...rest } = value;
    if (url) return element('span', {}, ...[kind].filter(Boolean).map(text => `${sentence(text)}: `), valueNode(url));
    return Object.values(rest).filter(inner => typeof inner !== 'object').join(' ');
  }
  if (!/^https?:\/\//.test(value) || !URL.canParse(value)) return String(value);
  const { href, hostname, pathname } = new URL(value);
  const textContent = hostname.replace(/^www\./, '') + (pathname === '/' ? '' : decodeURI(pathname));
  return element('a', { href, title: href, textContent, target: '_blank', rel: 'noopener noreferrer' });
}

// author_citation and authorCitation -> Author citation
export function sentence(name) {
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
}
