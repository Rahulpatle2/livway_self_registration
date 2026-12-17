const formTemplateModel = require('../models/formTemplate.model.js')
const { buildForm } = require('../utils/buildForm.js')

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode })

const loadTemplate = async (templatename) => {
  const name = String(templatename || '').trim()
  if (!name) throw httpError(400, 'templatename is required')

  const rows = await formTemplateModel.getTemplateRows(name)
  // Khali list ka matlab "is doctor ka form nahi hai"; log rakho taaki naam-mismatch pakda jaye
  if (!rows.length) console.warn(`[form] no template rows found for "${name}"`)

  return {
    fields: buildForm(rows), // [{ id, name, type, label, mandatory, options }]
    // DB mein jaisa likha hai waisa naam (client ne lowercase bheja hoga): SubModule isi se banta hai
    canonicalName: rows[0]?.TemplateName || name,
  }
}

exports.getDoctorFormTemplate = async (templatename) => (await loadTemplate(templatename)).fields

const SINGLE_CHOICE = ['combo', 'dropdown', 'radio']

// ⚠️ Desktop ke saath match karna hai. Time ke liye desktop data mein 'HH:mm:ss' (24 ghante) mila (18:00:00).
// Date ke liye desktop mein formats mile-jule hain; Kiran sir se confirm karke yahin badlo: 'yyyy-MM-dd' ya 'dd-MM-yyyy'.
const DATE_DB_FORMAT = 'yyyy-MM-dd'
const MAX_SIGN_LENGTH = 300000 // characters (base64 PNG). Data column itna bada hona chahiye, neeche README dekho

// Type ke hisaab se value check karke DB wali shakl mein badalta hai. Galat ho to error text return karta hai.
const toDbValue = (f, v) => {
  if (f.type === 'time') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return { error: `${f.name}: time must be HH:mm` }
    return { value: `${v}:00` }
  }
  if (f.type === 'datet') {
    // Date + time: app 'yyyy-MM-dd HH:mm' bhejta hai, DB mein 'yyyy-MM-dd HH:mm:ss' (desktop ke data jaisa) jaata hai
    if (!/^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$/.test(v)) return { error: `${f.name}: must be yyyy-mm-dd HH:mm` }
    return { value: `${v}:00` }
  }
  if (f.type === 'daten') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
    if (!m) return { error: `${f.name}: date must be yyyy-mm-dd` }
    return { value: DATE_DB_FORMAT === 'dd-MM-yyyy' ? `${m[3]}-${m[2]}-${m[1]}` : v }
  }
  if (f.type === 'sign') {
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v)) return { error: `${f.name}: signature must be a PNG image` }
    if (v.length > MAX_SIGN_LENGTH) return { error: `${f.name}: signature is too large` }
    return { value: v }
  }
  return { value: v }
}

exports.saveDoctorForm = async ({ patientId, encounterId, values, userStamp, templatename }) => {
  const { fields, canonicalName } = await loadTemplate(templatename)
  if (!fields.length) throw httpError(404, 'Form template not found')

  // Template se allowed fields: client koi bhi random Field nahi likh sakta
  const byName = new Map(fields.filter((f) => f.type !== 'label').map((f) => [f.name, f]))

  const rows = [] // [field, data]; multi-select ki ek field ke liye kai rows
  const problems = []
  for (const [field, raw] of Object.entries(values)) {
    const f = byName.get(field)
    if (!f) {
      problems.push(`Unknown field: ${field}`)
      continue
    }
    const list = (Array.isArray(raw) ? raw : [raw])
      .filter((v) => v !== '' && v != null && String(v).trim() !== '')
      .map(String)
    if (!list.length) continue

    const multi = f.type === 'check' && f.options.length > 0
    if (list.length > 1 && !multi) problems.push(`${field}: only one value allowed`)
    if ((SINGLE_CHOICE.includes(f.type) || multi) && list.some((v) => !f.options.includes(v))) {
      problems.push(`${field}: value is not one of the template options`)
    }
    list.forEach((v) => {
      const out = toDbValue(f, v)
      if (out.error) problems.push(out.error)
      else rows.push([field, out.value])
    })
  }
  if (problems.length) throw httpError(400, problems.join('; '))
  if (!rows.length) return { saved: 0, skippedFields: 0 }

  const subModule = `${canonicalName}|TempTab_${canonicalName}`
  return formTemplateModel.saveDoctorForm({ patientId, encounterId, rows, subModule, userStamp })
}