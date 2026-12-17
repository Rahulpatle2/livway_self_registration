// Turns templatetable rows (one row per PROPERTY) into one clean object per CONTROL.
// rows = SELECT TemplateID, ControlID, ControlName, ControlType, PropertyName, PropertyValue
//        FROM templatetable WHERE LOWER(TemplateName) = LOWER(?) ORDER BY TemplateID

const truthy = (v) => ['1', 'true', 'yes'].includes(String(v ?? '').trim().toLowerCase())
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
// The table stores 1 as 'True' and 0 as 'False' in some columns (DisplaySeq, Row, Col): turn both into numbers
const num = (v) => {
  const s = String(v ?? '').trim().toLowerCase()
  if (s === 'true') return 1
  if (s === 'false') return 0
  return /^-?\d+$/.test(s) ? parseInt(s, 10) : null
}

// All ControlTypes in templatetable: Label, Textb, Combo, Datag, DateN, ExRich, Check, Butto, DateT, RichT, Radio, Graph, dropdown
// Meaning of the types the app renders:
//   daten = date only | time = time only | datet = date AND time | sign = signature canvas
//   check with options = checkbox list
// Dropped on purpose: 'butto' (desktop button), 'graph' (desktop chart) and 'datag' (a DataGrid: the saved data shows
// Datagrid_* fields stored as many rows of cells, so it is not a date and needs its own grid screen).
const SUPPORTED = ['textb', 'combo', 'dropdown', 'check', 'radio', 'daten', 'time', 'datet', 'sign', 'richt', 'exrich']

function buildForm(rows) {
  const byControl = new Map() // Map keeps insertion (TemplateID) order
  for (const r of rows) {
    if (!byControl.has(r.ControlID)) {
      byControl.set(r.ControlID, {
        controlId: r.ControlID,
        controlName: r.ControlName,           // exact string, used as `Field` when saving
        type: String(r.ControlType).trim().toLowerCase(),
        items: [],                            // ListItem* values, in row order
        props: {},
        firstRow: r.TemplateID,
      })
    }
    const c = byControl.get(r.ControlID)
    if (/^ListItem\d+$/i.test(r.PropertyName)) c.items.push(String(r.PropertyValue))
    else c.props[r.PropertyName] = r.PropertyValue
  }

  const all = [...byControl.values()]
  const rowOf = (c) => (num(c.props.Row) === null ? '' : String(num(c.props.Row)))
  const inputRows = new Set(all.filter((c) => c.type !== 'label' && rowOf(c) !== '').map(rowOf))
  const inputNames = new Set(all.filter((c) => c.type !== 'label').map((c) => c.controlName))

  return all
    // a Label sitting in the same Row as an input (or sharing its ControlName) is only that input's caption.
    // Names are NOT reliable: 'X_Label' / 'X_Textb' and 'X_label' / 'X' exist in the sample, so Row is checked first.
    .filter((c) => c.type !== 'label' || !((rowOf(c) !== '' && inputRows.has(rowOf(c))) || inputNames.has(c.controlName)))
    .filter((c) => c.type === 'label' || SUPPORTED.includes(c.type))
    .map((c) => {
      const p = c.props
      const seq = num(p.DisplaySeq)
      return {
        id: c.controlId,                      // unique -> React key
        name: c.controlName,                  // saved as Field
        type: c.type,
        label: clean(p.DisplayName).replace(/:$/, '') || clean(c.controlName.replace(/_/g, ' ')),
        mandatory: truthy(p.Mandatroy),       // (sic) spelled this way in the DB
        // Options EXACT as in the DB (double spaces/typos included): desktop saves them verbatim, so we must too.
        // A 'check' with options is a multi-select list (desktop saves one row per ticked item).
        options: c.items.map((v) => String(v)).filter((v) => v.trim() !== ''),
        seq,
        _order: c.firstRow,
      }
    })
    // DisplaySeq when present, otherwise keep the TemplateID order
    .sort((a, b) => (a.seq ?? 1e9) - (b.seq ?? 1e9) || a._order - b._order)
    .map(({ _order, seq, ...f }) => f)
}

module.exports = { buildForm }