window.__audit = (w) => {
  const doc = w.document;
  const vw = doc.documentElement.clientWidth;
  const style = (el, pseudo) => w.getComputedStyle(el, pseudo);
  const describe = (el) => {
    const classes = typeof el.className === 'string' ? el.className.split(' ').slice(0, 4).join('.') : '';
    const text = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 32);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${classes ? `.${classes}` : ''} "${text}"`;
  };
  const isVisible = (el) => {
    const box = el.getBoundingClientRect();
    const s = style(el);
    return box.width > 0 && box.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const isClipped = (el) => {
    for (let parent = el.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
      if (/(auto|scroll|hidden|clip)/.test(style(parent).overflowX)) return true;
    }
    return false;
  };
  const scrollParent = (el) => {
    for (let parent = el.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
      if (/(auto|scroll)/.test(style(parent).overflowX) && parent.scrollWidth > parent.clientWidth) return parent;
    }
    return null;
  };
  const result = {
    url: w.location.pathname + w.location.search,
    width: vw,
    pageScrollWidth: doc.documentElement.scrollWidth,
    overflow: [],
    small: [],
    smallInputFont: [],
    tinyText: [],
    hiddenActiveTabs: [],
  };
  for (const el of doc.body.querySelectorAll('*')) {
    if (!isVisible(el) || style(el).position === 'fixed') continue;
    const box = el.getBoundingClientRect();
    if ((box.right > vw + 1 || box.left < -1) && !isClipped(el)) {
      result.overflow.push(`${describe(el)} [${Math.round(box.left)}..${Math.round(box.right)}]`);
    }
  }
  const interactive = 'a[href],button,[role=button],[role=tab],[role=radio],[role=switch],[role=combobox],input,select,textarea';
  for (const el of doc.querySelectorAll(interactive)) {
    if (!isVisible(el) || el.closest('[aria-hidden=true]') || el.classList.contains('sr-only')) continue;
    if (el.closest('.maplibregl-ctrl-attrib')) continue;
    const box = el.getBoundingClientRect();
    const after = style(el, '::after');
    const hasHitArea = after.content !== 'none' && after.position === 'absolute' && parseFloat(after.width) >= 44 && parseFloat(after.height) >= 44;
    const isInlineLink = el.tagName === 'A' && style(el).display === 'inline';
    const isBox = ['checkbox', 'radio'].includes(el.type);
    if (!hasHitArea && !isInlineLink && !isBox && (box.height < 40 || box.width < 40)) {
      result.small.push(`${describe(el)} ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    const isTextField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) && !['checkbox', 'radio', 'range', 'file', 'hidden', 'color'].includes(el.type) && !el.readOnly;
    if (isTextField && parseFloat(style(el).fontSize) < 16) {
      result.smallInputFont.push(`${describe(el)} ${style(el).fontSize}`);
    }
  }
  for (const el of doc.querySelectorAll('[aria-current=page],[aria-current=step],[aria-selected=true],[data-status=active],[data-state=active]')) {
    if (!isVisible(el)) continue;
    const container = scrollParent(el);
    if (!container) continue;
    const box = el.getBoundingClientRect();
    const frame = container.getBoundingClientRect();
    if (box.left < frame.left - 1 || box.right > frame.right + 1) result.hiddenActiveTabs.push(describe(el));
  }
  const tiny = new Set();
  for (const el of doc.body.querySelectorAll('*')) {
    if (!isVisible(el)) continue;
    const hasText = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim().length > 2);
    if (hasText && parseFloat(style(el).fontSize) < 12) tiny.add(`${describe(el)} ${style(el).fontSize}`);
  }
  result.tinyText = [...tiny];
  for (const key of ['overflow', 'small', 'smallInputFont', 'tinyText', 'hiddenActiveTabs']) result[key] = result[key].slice(0, 25);
  return result;
};

window.__auditRoutes = async (routes, width, height = 812) => {
  const results = [];
  for (const route of routes) {
    const frame = document.createElement('iframe');
    frame.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;border:0;z-index:-1;opacity:0;pointer-events:none`;
    frame.src = route;
    document.body.appendChild(frame);
    await new Promise((resolve) => { frame.onload = resolve; });
    await new Promise((resolve) => setTimeout(resolve, 3500));
    try {
      results.push(window.__audit(frame.contentWindow));
    } catch (error) {
      results.push({ url: route, error: String(error) });
    }
    frame.remove();
  }
  return results;
};

'audit ready';
