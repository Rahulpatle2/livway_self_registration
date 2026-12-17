const db = require('../config/db.js')

// ⚠️ Ye teen values desktop ke saath match honi chahiye. Pehle desktop se ek asli form save karke
// additional_info_tr_table mein dekho (query neeche README mein) aur yahin wahi values rakho.
const MODULE = 'OPD Visit'
const ENC_TYPE = 'OP'
const DEFAULT_USER_STAMP = 'self'

// Sirf wahi properties jo form banane ke liye chahiye (X/Y/W/colours nahi).
// LOWER(...) => template ka naam case-sensitive collation par bhi match hoga.
exports.getTemplateRows = async (templatename) => {
  const [rows] = await db.query(
    `SELECT TemplateID, TemplateName, ControlID, ControlName, ControlType, PropertyName, PropertyValue
       FROM templatetable
      WHERE LOWER(TemplateName) = LOWER(?)
        AND (PropertyName IN ('DisplayName', 'DisplaySeq', 'Row', 'Mandatroy')
             OR PropertyName LIKE 'ListItem%')
      ORDER BY TemplateID`,
    [templatename]
  )
  return rows
}

// rows = [[field, data], ...]   (ek field ki kai rows ho sakti hain: multi-select)
// subModule = "<TemplateName>|TempTab_<TemplateName>" (desktop ka pattern, SubModule aur LabelID dono mein)
// Jo Field is encounter ke liye pehle se saved hai use dobara insert nahi karte
// (double tap / retry par duplicate nahi banta, aur purana data kabhi delete nahi hota).
exports.saveDoctorForm = async ({ patientId, encounterId, rows, subModule, userStamp }) => {
  const conn = await db.getConnection()
  try {
    await conn.beginTransaction()

    const fieldNames = [...new Set(rows.map(([f]) => f))]
    const [existing] = await conn.query(
      `SELECT DISTINCT Field FROM additional_info_tr_table
        WHERE module = ? AND SubModule = ? AND PatientID = ? AND EncounterID = ?
          AND EncounterType = ? AND Field IN (?)`,
      [MODULE, subModule, patientId, encounterId, ENC_TYPE, fieldNames]
    )
    const already = new Set(existing.map((r) => r.Field))
    const fresh = rows.filter(([f]) => !already.has(f))

    let saved = 0
    if (fresh.length) {
      const now = new Date()
      const [result] = await conn.query(
        `INSERT INTO additional_info_tr_table
           (module, SubModule, PatientID, EncounterID, EncounterType,
            Field, LabelID, Data, UserStamp, DateStamp, UpdateStatus)
         VALUES ?`,
        [
          fresh.map(([field, data]) => [
            MODULE, subModule, patientId, encounterId, ENC_TYPE,
            field, subModule, data, userStamp || DEFAULT_USER_STAMP, now, 'N',
          ]),
        ]
      )
      saved = result.affectedRows
    }

    await conn.commit()
    return { saved, skippedFields: already.size }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}