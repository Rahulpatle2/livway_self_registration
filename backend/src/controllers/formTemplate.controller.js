const formTemplateService = require('../services/formTemplate.service.js')

exports.getDoctorFormTemplate = async (req, res, next) => {
  try {
    const fields = await formTemplateService.getDoctorFormTemplate(req.params.templatename)
    console.log(fields)
    res.status(200).json({ success: true, data: fields })
  } catch (error) {
    next(error)
  }
}

exports.saveDoctorsForm = async (req, res, next) => {
  try {
    const { patientId, encounterId, values, userStamp, templatename } = req.body

    if (!patientId || !encounterId || !templatename || !values || typeof values !== 'object' || Array.isArray(values)) {
      return res.status(400).json({
        success: false,
        message: 'patientId, encounterId, templatename and values are required',
      })
    }

    const result = await formTemplateService.saveDoctorForm({
      patientId, encounterId, values, userStamp, templatename,
    })
    res.status(201).json({ success: true, data: result, message: 'form saved successfully' })
  } catch (error) {
    next(error)
  }
}