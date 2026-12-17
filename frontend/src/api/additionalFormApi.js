import api from './axiosInstance.js';

export const getDoctorForm = (templateName) =>
  api.get(`/formtemplate/${encodeURIComponent(templateName)}`);

export const submitDoctorForm = (patientId, encounterId, values, templatename, userStamp) =>
  api.post('/formtemplate/additional-info', { patientId, encounterId, values, templatename, userStamp });