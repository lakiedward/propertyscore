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

window.__layout = (w) => {
  const doc = w.document;
  const vw = doc.documentElement.clientWidth;
  const style = (el) => w.getComputedStyle(el);
  const main = doc.querySelector('main');
  if (!main) return { rhythm: [], rhythmValues: [], unevenBands: [], offRhythm: [], bleed: [], panelPadding: [], headingSizes: {} };
  const name = (el) => el.id || (typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : el.tagName.toLowerCase());
  const isPainted = (el, box) => {
    const s = style(el);
    return el.tagName === 'IMG' || s.boxShadow !== 'none' || s.backgroundImage !== 'none' || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && box.width < vw - 2);
  };
  const isClippedWithin = (el, root) => {
    const box = el.getBoundingClientRect();
    for (let parent = el.parentElement; parent && parent !== root; parent = parent.parentElement) {
      const s = style(parent);
      if (!/(auto|scroll|hidden|clip)/.test(s.overflowX + s.overflowY)) continue;
      const frame = parent.getBoundingClientRect();
      if (box.top < frame.top - 1 || box.bottom > frame.bottom + 1 || box.left < frame.left - 1 || box.right > frame.right + 1) return true;
    }
    return false;
  };
  const ink = (root) => {
    let top = Infinity;
    let bottom = -Infinity;
    for (const el of root.querySelectorAll('*')) {
      const box = el.getBoundingClientRect();
      const s = style(el);
      if (!box.width || !box.height || s.visibility === 'hidden' || s.opacity === '0' || s.position === 'fixed') continue;
      const hasText = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
      const isMedia = ['IMG', 'svg', 'CANVAS', 'VIDEO', 'BUTTON', 'INPUT'].includes(el.tagName);
      if (!(hasText || isMedia || isPainted(el, box)) || isClippedWithin(el, root)) continue;
      let block = el;
      while (style(block).display === 'inline' && block.parentElement && block.parentElement !== root) block = block.parentElement;
      const blockBox = block.getBoundingClientRect();
      top = Math.min(top, blockBox.top);
      bottom = Math.max(bottom, blockBox.bottom);
    }
    return { top, bottom };
  };
  const transparent = 'rgba(0, 0, 0, 0)';
  const visibleChildren = (el) => [...el.children].filter((child) => child.getBoundingClientRect().height > 0);
  let containers = visibleChildren(main);
  let inherited = style(main).backgroundColor;
  while (
    containers.length === 1 &&
    visibleChildren(containers[0]).some((child) => child.getBoundingClientRect().width >= vw - 2)
  ) {
    const [only] = containers;
    if (style(only).backgroundColor !== transparent && visibleChildren(only).every((child) => style(child).backgroundColor === transparent)) break;
    if (style(only).backgroundColor !== transparent) inherited = style(only).backgroundColor;
    containers = visibleChildren(only);
  }
  const units = [];
  for (const container of containers) {
    const own = style(container).backgroundColor === transparent ? inherited : style(container).backgroundColor;
    const children = visibleChildren(container);
    const splits = children.some((child) => child.getBoundingClientRect().width >= vw - 2 && style(child).backgroundColor !== transparent);
    if (splits) for (const child of children) units.push({ el: child, background: style(child).backgroundColor === transparent ? own : style(child).backgroundColor });
    else units.push({ el: container, background: own });
  }
  const runs = [];
  for (const unit of units) {
    const last = runs.at(-1);
    if (last && last.background === unit.background && unit.background !== transparent) last.bands.push(unit.el);
    else runs.push({ background: unit.background, bands: [unit.el] });
  }
  const rhythm = runs.map(({ background, bands: members }) => {
    const first = members[0];
    const end = members.at(-1);
    const top = ink(first).top - first.getBoundingClientRect().top;
    const bottom = end.getBoundingClientRect().bottom - ink(end).bottom;
    return { band: members.map(name).join(' + '), background, top: Math.round(top), bottom: Math.round(bottom) };
  });
  const unevenBands = rhythm.slice(1).filter((row) => Math.abs(row.top - row.bottom) > 2).map((row) => `${row.band} ${row.top}/${row.bottom}`);
  const offRhythm = vw < 820 ? rhythm.filter((row, index) => {
    const expectedTop = index === 0 ? 40 : 64;
    return Math.abs(row.top - expectedTop) > 2 || Math.abs(row.bottom - 64) > 2;
  }).map((row) => `${row.band} ${row.top}/${row.bottom}`) : [];
  const rhythmValues = [...new Set(rhythm.flatMap((row) => [row.top, row.bottom]).filter((value) => value > 0))].sort((a, b) => a - b);
  const wrap = (main.querySelector('.page-wrap') || main).getBoundingClientRect();
  const wrapPad = main.querySelector('.page-wrap') ? 0 : parseFloat(style(main).paddingLeft);
  const left = wrap.left + wrapPad;
  const right = wrap.right - wrapPad;
  const bleed = [];
  for (const el of main.querySelectorAll('*')) {
    const box = el.getBoundingClientRect();
    if (box.width < 20 || box.height < 20 || !isPainted(el, box) || isClippedWithin(el, main)) continue;
    const isFullBleed = box.left <= 1 && box.right >= vw - 1;
    if (!isFullBleed && (box.left < left - 2 || box.right > right + 2)) bleed.push(`${name(el)} [${Math.round(box.left)}..${Math.round(box.right)}] gutter [${Math.round(left)}..${Math.round(right)}]`);
  }
  const panels = [];
  for (const el of main.querySelectorAll('*')) {
    const box = el.getBoundingClientRect();
    const s = style(el);
    const pad = Math.round(Math.min(parseFloat(s.paddingLeft), parseFloat(s.paddingRight)));
    if (parseFloat(s.borderTopLeftRadius) < 12 || box.width < (right - left) * 0.85 || box.height < 120 || pad < 12) continue;
    if (s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.borderTopWidth === '0px' && s.boxShadow === 'none') continue;
    panels.push({ el: name(el), pad });
  }
  const counts = panels.reduce((acc, panel) => ({ ...acc, [panel.pad]: (acc[panel.pad] || 0) + 1 }), {});
  const usual = Number(Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
  const panelPadding = panels.filter((panel) => Math.abs(panel.pad - usual) > 4).map((panel) => `${panel.el} ${panel.pad}px (usual ${usual}px)`);
  const headingSizes = {};
  for (const tag of ['h1', 'h2', 'h3']) {
    const sizes = [...main.querySelectorAll(tag)].filter((el) => el.getBoundingClientRect().height > 0 && !el.classList.contains('sr-only')).map((el) => Math.round(parseFloat(style(el).fontSize)));
    headingSizes[tag] = [...new Set(sizes)].sort((a, b) => a - b);
  }
  return { rhythm, rhythmValues, unevenBands, offRhythm, bleed: bleed.slice(0, 25), panelPadding: panelPadding.slice(0, 25), headingSizes };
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
      results.push({ ...window.__audit(frame.contentWindow), ...window.__layout(frame.contentWindow) });
    } catch (error) {
      results.push({ url: route, error: String(error) });
    }
    frame.remove();
  }
  return results;
};

window.__snapshot = async (route, width, height = 900) => {
  const frame = document.createElement('iframe');
  frame.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;border:0;z-index:-1;opacity:0;pointer-events:none`;
  frame.src = route;
  document.body.appendChild(frame);
  await new Promise((resolve) => { frame.onload = resolve; });
  await new Promise((resolve) => setTimeout(resolve, 3500));
  const boxes = [...frame.contentWindow.document.querySelectorAll('main *')]
    .filter((el) => el.getBoundingClientRect().height > 0)
    .map((el) => {
      const box = el.getBoundingClientRect();
      const name = typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : el.tagName.toLowerCase();
      return { name, box: [box.left, box.top, box.width, box.height].map(Math.round).join(',') };
    });
  frame.remove();
  return boxes;
};

window.__compareSnapshots = (before, after) => {
  const changed = [];
  for (let index = 0; index < Math.max(before.length, after.length); index += 1) {
    if (before[index]?.box !== after[index]?.box) changed.push(`${before[index]?.name ?? '-'} ${before[index]?.box ?? '-'} → ${after[index]?.box ?? '-'}`);
  }
  return { elements: [before.length, after.length], changed: changed.length, first: changed.slice(0, 10) };
};

'audit ready';
