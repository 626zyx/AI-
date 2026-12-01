/* One action-column contract for generated tables and dynamically inserted markup. */
export const isActionColumn = column => String(column.title || '').trim() === '操作'
  || String(column.cls || '').split(/\s+/).includes('actions');

function rowCells(rows) {
  const occupied = [];
  return [...rows].flatMap(row => {
    let column = 0;
    const cells = [...row.cells].map(cell => {
      while (occupied[column] > 0) column++;
      const start = column, span = cell.colSpan || 1;
      for (let offset = 0; offset < span; offset++) occupied[column + offset] = cell.rowSpan || 1;
      column += span;
      return { cell, start, span };
    });
    occupied.forEach((remaining, index) => { occupied[index] = Math.max(0, remaining - 1); });
    return cells;
  });
}

export function enhanceTableActions(table) {
  const headers = rowCells(table.tHead?.rows || []);
  const action = headers.find(({cell,span}) => span === 1 && (cell.hasAttribute('data-table-action-column')
    || cell.textContent.replace(/\s+/g, '') === '操作'));
  const marked = new Set();
  if (action) {
    marked.add(action.cell);
    for (const section of [...table.tBodies, ...(table.tFoot ? [table.tFoot] : [])]) {
      for (const {cell,start,span} of rowCells(section.rows)) {
        // Summary and empty-state cells spanning several columns must scroll normally.
        if (start === action.start && span === 1) marked.add(cell);
      }
    }
  }
  table.classList.toggle('has-fixed-actions', Boolean(action));
  for (const row of table.rows) for (const cell of row.cells) cell.classList.toggle('table-action-cell', marked.has(cell));
}

export function mountTableActions(root = document.body) {
  if (!root) return () => {};
  const collect = (node, tables) => {
    const element = node.nodeType === 1 ? node : node.parentElement;
    if (!element) return;
    const owner = element.closest?.('table');
    if (owner) tables.add(owner);
    element.querySelectorAll?.('table').forEach(table => tables.add(table));
  };
  const initial = new Set();
  collect(root, initial);
  initial.forEach(enhanceTableActions);
  const Observer = root.ownerDocument.defaultView.MutationObserver;
  const observer = new Observer(records => {
    const tables = new Set();
    for (const record of records) {
      collect(record.target, tables);
      record.addedNodes.forEach(node => collect(node, tables));
    }
    for (const table of tables) if (root.contains(table)) enhanceTableActions(table);
  });
  // Our class changes are intentionally not observed; live rows, headings, and
  // complete page/modal replacements all arrive as content mutations.
  observer.observe(root, { childList:true, subtree:true, characterData:true });
  return () => observer.disconnect();
}
