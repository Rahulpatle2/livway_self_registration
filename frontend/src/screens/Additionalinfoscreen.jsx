import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  Image,
  ScrollView,
  TextInput,
  Pressable,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
} from 'react-native'
import { useTranslation } from 'react-i18next'
import CalendarPicker from '../components/CalendarPicker' // mode="any" se past, aaj aur future, teeno dates chun sakte ho
import SignaturePad from '../components/SignaturePad' // web par SignaturePad.web.js apne aap chunta hai
import { usePatient } from '../context/PatientContext.js'
import { getDoctorForm, submitDoctorForm } from '../api/additionalFormApi.js'

/*
  Backend (buildForm.js) se har field is shape mein aata hai:
  { id, name, type, label, mandatory, options[] }
    id   -> unique (ControlID)  -> React key + values ki key
    name -> ControlName         -> save karte waqt `Field` ban kar jaata hai
  Control types (DB): Label, Textb, Combo, Datag, DateN, ExRich, Check, Butto, DateT, RichT, Radio, Graph, dropdown
  Butto, Graph aur Datag (grid) abhi dikhaye nahi jaate, backend inhe hata deta hai.
  DateN = sirf date | Time = sirf time | DateT = date aur time | Sign = signature canvas | Check (options ke saath) = checkbox list
*/

// ─── Helpers ────────────────────────────────────────────────
// "Dr. Rahul Patle" -> "opd_additional_rahul_patle"
const toTemplateName = (name = '') =>
  'opd_additional_' +
  name
    .trim()
    .toLowerCase()
    .replace(/^dr\.\s*|^dr\s+/, '') // "Dr. " / "Dr." / "Dr " hatao
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')

const pad = (n) => String(n).padStart(2, '0')
// Save ke liye local yyyy-mm-dd (toISOString IST mein ek din peeche kar sakta hai)
const toYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
// Dikhane ke liye dd/mm/yyyy
const toDisplayDate = (ymd) => {
  const [y, m, d] = (ymd || '').split('-')
  return y && m && d ? `${d}/${m}/${y}` : ymd
}

const DATE_TYPES = ['daten'] // sirf date
const TIME_TYPES = ['time'] // sirf time
const DATETIME_TYPES = ['datet'] // date aur time dono
const SIGN_TYPES = ['sign'] // signature canvas
const SELECT_TYPES = ['combo', 'dropdown']
const MULTILINE_TYPES = ['richt', 'exrich']
const INPUT_TYPES = ['textb', 'check', 'radio', ...DATE_TYPES, ...TIME_TYPES, ...DATETIME_TYPES, ...SIGN_TYPES, ...SELECT_TYPES, ...MULTILINE_TYPES]
const FULL_WIDTH_TYPES = [...MULTILINE_TYPES, 'label', 'radio', 'check', 'sign']

// Checkbox list mein ek hi chuna jaa sake to true karo. Abhi kai chune jaa sakte hain
// (desktop mein bhi ek field ki kai rows save hoti hain).
const CHECK_SINGLE_SELECT = false

// 'HH:mm' (24 ghante) -> '02:30 PM'
const toDisplayTime = (hhmm) => {
  const [h, m] = (hhmm || '').split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm
  return `${pad(h % 12 === 0 ? 12 : h % 12)}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`
}

// DateT ki value 'yyyy-MM-dd HH:mm' hoti hai. Date ya time koi ek hi chuna ho to doosra hissa khali rehta hai.
const splitDT = (v) => {
  const [d = '', tm = ''] = String(v || '').split(' ')
  return { d, tm }
}
const joinDT = (d, tm) => (!d && !tm ? '' : `${d || ''} ${tm || ''}`)
const isPartialDT = (v) => {
  const { d, tm } = splitDT(v)
  return (!!d && !tm) || (!d && !!tm)
}

const typeOf = (f) => String(f?.type || '').toLowerCase()
const isInput = (f) => INPUT_TYPES.includes(typeOf(f))
const isEmpty = (v) => v === '' || v === undefined || v === null || (Array.isArray(v) && v.length === 0)

const CURRENT_STEP = 6
const FORM_PAD = 10
const FORM_RIGHT = 300 // tumhare original code wali paddingRight
const FORM_HEIGHT = 500 // tumhare original code wali height (isi se scroll chalta hai)

// ─── App Theme ──────────────────────────────────────────────
const TEAL = '#00A4A4'
const INK = '#001532'
const GREY = '#485260'
const MUTED = '#737373'
const BORDER = '#73737340'
const LINE = '#73737326'
const DANGER = '#A11D1D'

// ─── Time picker (hour / minute / AM-PM) ────────────────────
const ITEM_H = 46
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)

function TimePickerModal({ visible, value, onClose, onSelect, t }) {
  const [hour, setHour] = useState(12)
  const [minute, setMinute] = useState(0)
  const [pm, setPm] = useState(false)
  const hourRef = useRef(null)
  const minRef = useRef(null)

  useEffect(() => {
    if (!visible) return undefined
    const [h, m] = String(value || '').split(':').map(Number)
    const now = new Date()
    const h24 = Number.isFinite(h) ? h : now.getHours()
    const mm = Number.isFinite(m) ? m : now.getMinutes()
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12
    setHour(h12)
    setMinute(mm)
    setPm(h24 >= 12)
    const id = setTimeout(() => {
      hourRef.current?.scrollTo({ y: Math.max(0, (h12 - 2) * ITEM_H), animated: false })
      minRef.current?.scrollTo({ y: Math.max(0, (mm - 1) * ITEM_H), animated: false })
    }, 50)
    return () => clearTimeout(id)
  }, [visible])

  const column = (items, selected, onPick, ref, fmt) => (
    <ScrollView ref={ref} style={styles.timeCol} showsVerticalScrollIndicator>
      {items.map((n) => (
        <Pressable
          key={n}
          style={[styles.timeItem, n === selected && styles.timeItemActive]}
          onPress={() => onPick(n)}
        >
          <Text style={[styles.timeItemText, n === selected && styles.timeItemTextActive]}>{fmt(n)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  )

  const confirm = () => {
    const h24 = (hour % 12) + (pm ? 12 : 0)
    onSelect(`${pad(h24)}:${pad(minute)}`)
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable style={styles.timeCard} onPress={() => {}}>
          <Text style={styles.timeTitle}>{t('additional_info.select_time', { defaultValue: 'Select time' })}</Text>
          <View style={styles.timeCols}>
            {column(HOURS, hour, setHour, hourRef, (n) => pad(n))}
            {column(MINUTES, minute, setMinute, minRef, (n) => pad(n))}
            <View style={styles.ampmCol}>
              {[false, true].map((isPm) => (
                <Pressable
                  key={String(isPm)}
                  style={[styles.timeItem, styles.ampmItem, pm === isPm && styles.timeItemActive]}
                  onPress={() => setPm(isPm)}
                >
                  <Text style={[styles.timeItemText, pm === isPm && styles.timeItemTextActive]}>
                    {isPm ? 'PM' : 'AM'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.timeActions}>
            <Pressable onPress={onClose} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>{t('common.cancel', { defaultValue: 'Cancel' })}</Text>
            </Pressable>
            <Pressable onPress={confirm} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>{t('common.ok', { defaultValue: 'OK' })}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

// ─── Screen ─────────────────────────────────────────────────
export default function AdditionalInfoScreen({ navigation, route }) {
  const { t, i18n } = useTranslation()
  const { width } = useWindowDimensions()
  const { patientId: ctxPatientId, encounterId: ctxEncounterId, mobile, department, doctor } = usePatient()
  const { bookingDetails } = route.params || {}

  // Booking API ka response: { success, data: { opEncounterId, patientId, ... } }
  // Context mein encounterId set nahi hota, isliye booking response se lete hain.
  const booked = bookingDetails?.data ?? bookingDetails
  const patientId = ctxPatientId ?? booked?.patientId
  const encounterId = ctxEncounterId ?? booked?.opEncounterId

  const doctorName = typeof doctor === 'string' ? doctor : doctor?.PractName
  const departmentName = typeof department === 'string' ? department : department?.specialty
  const templateName = useMemo(() => toTemplateName(doctorName), [doctorName])

  const [fields, setFields] = useState([])
  const [values, setValues] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('') // Alert.alert web pe kaam nahi karta, isliye inline error
  const [missingIds, setMissingIds] = useState([]) // mandatory aur khali fields (red border)
  const [calendarFor, setCalendarFor] = useState(null) // date field ka id
  const [timeFor, setTimeFor] = useState(null) // time field ka id
  const [scrollLocked, setScrollLocked] = useState(false) // signature banate waqt scroll band
  const [selectFor, setSelectFor] = useState(null) // dropdown field (poora object)
  const [areaWidth, setAreaWidth] = useState(0)

  // Form ki asli width (sidebar ke baad jitni jagah bachi) se columns tay hote hain
  const usable = Math.max((areaWidth || width - 380) - 2 * FORM_PAD - FORM_RIGHT, 0)
  const columns = usable >= 560 ? 2 : 1

  const setValue = (id, v) => {
    setValues((p) => ({ ...p, [id]: v }))
    setMissingIds((p) => p.filter((x) => x !== id))
    setFormError('')
  }

  const isDateTimeField = (id) => DATETIME_TYPES.includes(typeOf(fields.find((f) => f.id === id)))

  // Calendar khulte waqt pehle chuni hui date dikhao (DateT mein value ka sirf date wala hissa)
  // useMemo: CalendarPicker ka useEffect initialDate par chalta hai, har render par naya Date object banega to
  // calendar baar-baar reset hota rahega. Isliye sirf tab naya Date banta hai jab string badle.
  const calendarRaw =
    calendarFor === null ? '' : isDateTimeField(calendarFor) ? splitDT(values[calendarFor]).d : values[calendarFor] || ''
  const calendarInitialDate = useMemo(() => (calendarRaw ? new Date(`${calendarRaw}T00:00:00`) : null), [calendarRaw])

  // Save ya skip ke baad agli screen
  const goNext = () =>
    navigation.replace('AppointmentConfirmed', { department: departmentName, doctor, bookingDetails })

  // ─── Template load ────────────────────────────────────────
  const loadTemplate = async (isCancelled = () => false) => {
    try {
      setLoading(true)
      setLoadError(null)
      const res = await getDoctorForm(templateName)
      console.log(res)
      if (isCancelled()) return
      const list = Array.isArray(res?.data?.data) ? res.data.data : []
      if (list.length === 0) {
        goNext() // is doctor ka koi template nahi, seedha aage
        return
      }
      setFields(list)
    } catch (e) {
      if (isCancelled()) return
      console.error('Form template error:', e)
      setLoadError(t('common.error_loading_data', { defaultValue: 'Could not load the form' }))
    } finally {
      if (!isCancelled()) setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    setValues({}) // form hamesha khali se shuru
    setMissingIds([])
    setFormError('')
    if (!doctorName) {
      goNext()
      return undefined
    }
    loadTemplate(() => cancelled)
    return () => {
      cancelled = true
    }
  }, [templateName])

  // ─── Fields ko sections mein baanto ───────────────────────
  // Backend optional `section` bhej sakta hai; na ho to sab ek hi bina-header block mein aate hain
  const sections = useMemo(() => {
    const visible = fields.filter((f) => typeOf(f) === 'label' || isInput(f))
    const out = []
    visible.forEach((f) => {
      const name = f.section || ''
      const last = out[out.length - 1]
      if (last && last.name === name) last.items.push(f)
      else out.push({ name, items: [f] })
    })
    return out
  }, [fields])

  // Sirf input fields mandatory ginte hain (Label mein kuch bhara nahi ja sakta)
  const hasMandatory = fields.some((f) => f.mandatory && isInput(f))

  // ─── Save ─────────────────────────────────────────────────
  const handleSave = async () => {
    const missing = fields.filter((f) => f.mandatory && isInput(f) && String(values[f.id] ?? '').trim() === '')
    if (missing.length) {
      setMissingIds(missing.map((f) => f.id))
      setFormError(
        `${t('additional_info.required_title', { defaultValue: 'Please fill the required fields' })}: ` +
          missing.map((f) => f.label).join(', ')
      )
      return
    }

    // DateT: date aur time dono chahiye (ek hi chuna ho to rok do)
    const partial = fields.filter((f) => DATETIME_TYPES.includes(typeOf(f)) && isPartialDT(values[f.id]))
    if (partial.length) {
      setMissingIds(partial.map((f) => f.id))
      setFormError(
        `${t('additional_info.date_time_both', { defaultValue: 'Please select both date and time' })}: ` +
          partial.map((f) => f.label).join(', ')
      )
      return
    }

    // { ControlName: value } , khali values nahi bhejte
    const payload = {}
    fields.forEach((f) => {
      if (!isInput(f)) return
      const v = values[f.id]
      if (!isEmpty(v) && String(v).trim() !== '') payload[f.name ?? f.id] = v // array bhi ja sakta hai (multi-select)
    })

    if (Object.keys(payload).length === 0) {
      goNext()
      return
    }
    if (!patientId || !encounterId) {
      setFormError('Visit details are missing. Please contact the front desk.')
      return
    }
    try {
      setSaving(true)
      setFormError('')
      await submitDoctorForm(patientId, encounterId, payload, templateName)
      goNext()
    } catch (e) {
      console.error('Save form error:', e)
      setFormError(e?.response?.data?.message || 'Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // ─── Input renderer ───────────────────────────────────────
  const renderInput = (f) => {
    const type = typeOf(f)
    const v = values[f.id] ?? ''
    const options = Array.isArray(f.options) ? f.options : []
    const bad = missingIds.includes(f.id)
    const errStyle = bad ? styles.inputError : null

    if (SELECT_TYPES.includes(type)) {
      return (
        <Pressable style={[styles.input, errStyle]} onPress={() => setSelectFor(f)}>
          <Text style={[styles.inputText, !v && styles.placeholder]} numberOfLines={1}>
            {v ? String(v).trim() : t('additional_info.select', { defaultValue: 'Select' })}
          </Text>
          <Text style={styles.arrow}>⌄</Text>
        </Pressable>
      )
    }

    if (MULTILINE_TYPES.includes(type)) {
      return (
        <TextInput
          style={[styles.input, styles.multiline, errStyle]}
          multiline
          textAlignVertical="top"
          value={v}
          onChangeText={(x) => setValue(f.id, x)}
        />
      )
    }

    if (DATE_TYPES.includes(type)) {
      return (
        <Pressable style={[styles.input, errStyle]} onPress={() => setCalendarFor(f.id)}>
          <Text style={[styles.inputText, !v && styles.placeholder]}>
            {v ? toDisplayDate(v) : t('additional_info.select_date', { defaultValue: 'Select date' })}
          </Text>
          <Text style={styles.arrow}>⌄</Text>
        </Pressable>
      )
    }

    if (DATETIME_TYPES.includes(type)) {
      const { d, tm } = splitDT(v)
      return (
        <View style={styles.dtRow}>
          <Pressable style={[styles.input, styles.dtPart, errStyle]} onPress={() => setCalendarFor(f.id)}>
            <Text style={[styles.inputText, !d && styles.placeholder]} numberOfLines={1}>
              {d ? toDisplayDate(d) : t('additional_info.select_date', { defaultValue: 'Select date' })}
            </Text>
            <Text style={styles.arrow}>⌄</Text>
          </Pressable>
          <Pressable style={[styles.input, styles.dtPart, errStyle]} onPress={() => setTimeFor(f.id)}>
            <Text style={[styles.inputText, !tm && styles.placeholder]} numberOfLines={1}>
              {tm ? toDisplayTime(tm) : t('additional_info.select_time', { defaultValue: 'Select time' })}
            </Text>
            <Text style={styles.arrow}>⌄</Text>
          </Pressable>
        </View>
      )
    }

    if (TIME_TYPES.includes(type)) {
      return (
        <Pressable style={[styles.input, errStyle]} onPress={() => setTimeFor(f.id)}>
          <Text style={[styles.inputText, !v && styles.placeholder]}>
            {v ? toDisplayTime(v) : t('additional_info.select_time', { defaultValue: 'Select time' })}
          </Text>
          <Text style={styles.arrow}>⌄</Text>
        </Pressable>
      )
    }

    if (SIGN_TYPES.includes(type)) {
      return (
        <SignaturePad
          value={v}
          onChange={(img) => setValue(f.id, img)}
          onDrawing={setScrollLocked}
          invalid={bad}
          clearLabel={t('additional_info.clear', { defaultValue: 'Clear' })}
          hint={t('additional_info.sign_here', { defaultValue: 'Sign here' })}
        />
      )
    }

    if (type === 'radio') {
      return (
        <View style={[styles.chipRow, bad && styles.chipRowError]}>
          {options.map((o, i) => {
            const active = v === o
            return (
              <Pressable
                key={`${o}-${i}`}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setValue(f.id, active ? '' : o)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{String(o).trim()}</Text>
              </Pressable>
            )
          })}
        </View>
      )
    }

    if (type === 'check' && options.length > 0) {
      // Checkbox list: DisplayName upar label hai, har ListItem ek checkbox. Value ek array hai
      // (desktop har tick kiye item ki alag row save karta hai).
      const picked = Array.isArray(v) ? v : []
      const toggle = (o, active) => {
        if (CHECK_SINGLE_SELECT) setValue(f.id, active ? [] : [o])
        else setValue(f.id, active ? picked.filter((x) => x !== o) : [...picked, o])
      }
      return (
        <View style={[styles.checkList, bad && styles.chipRowError]}>
          {options.map((o, i) => {
            const active = picked.includes(o)
            return (
              <Pressable key={`${o}-${i}`} style={styles.checkRow} onPress={() => toggle(o, active)}>
                <View style={[styles.checkBox, active && styles.checkBoxOn]}>
                  {active && <Text style={styles.checkMark}>✓</Text>}
                </View>
                <Text style={styles.checkText}>{String(o).trim()}</Text>
              </Pressable>
            )
          })}
        </View>
      )
    }

    if (type === 'check') {
      // Bina options wala check: ek simple tick (Yes / No)
      const on = v === 'Yes'
      return (
        <Pressable style={styles.checkRow} onPress={() => setValue(f.id, on ? 'No' : 'Yes')}>
          <View style={[styles.checkBox, on && styles.checkBoxOn, bad && styles.inputError]}>
            {on && <Text style={styles.checkMark}>✓</Text>}
          </View>
          <Text style={styles.checkText}>{t('additional_info.yes', { defaultValue: 'Yes' })}</Text>
        </Pressable>
      )
    }

    // textb (aur koi bhi unknown input type text jaisa hi chalega)
    return <TextInput style={[styles.input, errStyle]} value={v} onChangeText={(x) => setValue(f.id, x)} />
  }

  // ─── Sidebar steps ────────────────────────────────────────
  const STEPS = [
    {
      id: 1,
      label: t('registration_progress.mobile_number'),
      sub: mobile ? String(mobile) : '',
      icon: require('../assets/iPhone 14.png'),
    },
    {
      id: 2,
      label: t('registration_progress.verification'),
      sub: t('registration_progress.verified_successfully'),
      icon: require('../assets/Instagram Verification Badge.png'),
    },
    {
      id: 3,
      label: t('registration_progress.patient_information'),
      sub: t('registration_progress.details_saved', { defaultValue: 'Details Saved' }),
      icon: require('../assets/Person.png'),
    },
    {
      id: 4,
      label: t('registration_progress.department_selection'),
      sub: departmentName || '',
      icon: require('../assets/Department (1).png'),
    },
    {
      id: 5,
      label: t('registration_progress.doctor_selection'),
      sub: doctorName ? `${doctorName} ${t('select_doctor.selected', { defaultValue: 'Selected' })}` : '',
      icon: require('../assets/Doctor Male.png'),
    },
    {
      id: 6,
      label: t('registration_progress.additional_information', { defaultValue: 'Additional Information' }),
      sub: t('registration_progress.preliminary_questions', { defaultValue: 'Preliminary Clinical Questions' }),
      icon: require('../assets/Person.png'), // placeholder icon, apna asset laga sakte ho
    },
    {
      id: 7,
      label: t('registration_progress.confirmation'),
      sub: t('registration_progress.token_slot', { defaultValue: 'Token & Slot Generation' }),
      icon: require('../assets/Task Completed.png'),
    },
  ]

  const langColor = (code) => (i18n.language === code ? TEAL : '#000000')

  // ─── UI ───────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      {/* ── HEADER (Back button jaanbujhkar nahi: booking ho chuki hai) ── */}
      <View style={styles.header}>
        <View style={styles.headerLeft} />
        <Image source={require('../assets/balaji-logo.png')} style={styles.logo} resizeMode="contain" />
        <View style={styles.secureBadge}>
          <Image source={require('../assets/secure-icon.png')} style={styles.secureIcon} resizeMode="contain" />
          <Text style={styles.secureText}>{t('common.secure_badge')}</Text>
        </View>
      </View>

      {/* ── BODY ── */}
      <View style={styles.body}>
        {/* ── SIDEBAR ── */}
        <View style={styles.sidebar}>
          <View style={{ rowGap: 10 }}>
            <Text style={styles.sidebarTitle}>{t('registration_progress.title')}</Text>

            {STEPS.map((step, index) => {
              const isCompleted = step.id < CURRENT_STEP
              const isCurrent = step.id === CURRENT_STEP
              return (
                <View key={step.id} style={styles.stepRow}>
                  <View
                    style={[
                      styles.stepCircle,
                      isCompleted && styles.stepCircleCompleted,
                      isCurrent && styles.stepCircleCurrent,
                    ]}
                  >
                    {isCompleted ? (
                      <Text style={styles.stepCheck}>✓</Text>
                    ) : (
                      <Text style={[styles.stepNumber, isCurrent && { color: '#ffffff' }]}>{step.id}</Text>
                    )}
                  </View>

                  <Image style={styles.stepIcon} source={step.icon} resizeMode="contain" />

                  <View>
                    <Text
                      style={[
                        styles.stepLabel,
                        isCompleted && styles.stepLabelCompleted,
                        isCurrent && styles.stepLabelCurrent,
                      ]}
                    >
                      {step.label}
                    </Text>
                    {!!step.sub && <Text style={styles.stepSubLabel}>{step.sub}</Text>}
                  </View>

                  {index < STEPS.length - 1 && (
                    <View style={[styles.connector, isCompleted && styles.connectorCompleted]} />
                  )}
                </View>
              )
            })}
          </View>

          <View style={styles.sidebarNote}>
            <Image style={styles.sidebarNoteIcon} source={require('../assets/Light.png')} resizeMode="contain" />
            <Text style={styles.sidebarNoteText}>{t('patient_info.footer_tag')}</Text>
          </View>
        </View>

        {/* ── FORM AREA (tumhara original ScrollView, same scroll behaviour) ── */}
        <ScrollView
          style={styles.formArea}
          scrollEnabled={!scrollLocked}
          onLayout={(e) => setAreaWidth(e.nativeEvent.layout.width)}
        >
          <View style={styles.formHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.formTitle}>
                {t('additional_info.title', { defaultValue: 'Additional information' })}
              </Text>
              <Text style={styles.formSubtitle}>
                {t('additional_info.subtitle_prefix', { defaultValue: 'Answer the questions below for ' })}
                <Text style={styles.formSubtitleBold}>{doctorName}</Text>
                {t('additional_info.subtitle_suffix', { defaultValue: '. You can skip any you are unsure about.' })}
              </Text>
            </View>
            {!!departmentName && (
              <View style={styles.deptBadge}>
                <Text style={styles.deptBadgeText} numberOfLines={1}>
                  {departmentName}
                </Text>
              </View>
            )}
          </View>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={TEAL} />
              <Text style={styles.stateText}>{t('common.loading', { defaultValue: 'Loading...' })}</Text>
            </View>
          ) : loadError ? (
            <View style={styles.center}>
              <Text style={[styles.stateText, { color: DANGER }]}>{loadError}</Text>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Pressable style={styles.secondaryButton} onPress={() => loadTemplate()}>
                  <Text style={styles.secondaryButtonText}>{t('common.retry', { defaultValue: 'Try again' })}</Text>
                </Pressable>
                <Pressable style={styles.primaryButton} onPress={goNext}>
                  <Text style={styles.primaryButtonText}>{t('common.skip', { defaultValue: 'Skip' })}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <ScrollView
                style={{ flex: 1, minHeight: 0 }}
                contentContainerStyle={{ paddingBottom: 16 }}
                showsVerticalScrollIndicator
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                scrollEnabled={!scrollLocked}
              >
                {sections.map((sec, si) => (
                  <View key={`${sec.name}-${si}`} style={[styles.section, si > 0 && styles.sectionDivider]}>
                    {!!sec.name && (
                      <View style={styles.sectionHead}>
                        <View style={styles.sectionDot} />
                        <Text style={styles.sectionTitle}>{String(sec.name).toUpperCase()}</Text>
                      </View>
                    )}
                    <View style={styles.grid}>
                      {sec.items.map((f) => {
                        const type = typeOf(f)
                        const full = columns === 1 || FULL_WIDTH_TYPES.includes(type)
                        // % width: scrollbar ki jagah ghat bhi jaye to columns neeche wrap nahi hote
                        return (
                          <View key={f.id} style={[styles.fieldBox, { width: full ? '100%' : '48.5%' }]}>
                            <Text style={type === 'label' ? styles.heading : styles.label}>
                              {f.label}
                              {f.mandatory && type !== 'label' ? <Text style={styles.required}> *</Text> : null}
                            </Text>
                            {type !== 'label' && renderInput(f)}
                          </View>
                        )
                      })}
                    </View>
                  </View>
                ))}
              </ScrollView>

              {/* Hamesha dikhne wali action bar */}
              {!!formError && <Text style={styles.errorText}>{formError}</Text>}
              <View style={styles.actionBar}>
                {hasMandatory ? (
                  <View style={{ width: 110 }} />
                ) : (
                  <Pressable onPress={goNext} disabled={saving} style={{ width: 110 }}>
                    <Text style={styles.skipText}>{t('additional_info.skip', { defaultValue: 'Skip for now' })}</Text>
                  </Pressable>
                )}
                <Text style={styles.noteText} numberOfLines={2}>
                  ℹ️{' '}
                  {t('additional_info.note', {
                    defaultValue: 'Wait times and doctor assessment are expedited when details are provided',
                  })}
                </Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.primaryButtonPressed,
                    saving && styles.primaryButtonDisabled,
                  ]}
                  onPress={handleSave}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      {t('additional_info.save', { defaultValue: 'Save and continue' })} →
                    </Text>
                  )}
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </View>

      {/* ── FOOTER ── */}
      <View style={styles.footer}>
        <View style={styles.footerLeft}>
          <View style={styles.footerLangActive}>
            <Image source={require('../assets/Globe.png')} style={styles.footerIcon} resizeMode="contain" />
            <TouchableOpacity onPress={() => i18n.changeLanguage('en')}>
              <Text style={[styles.footerText, { color: langColor('en') }]}>{t('common.english')}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.footerDivider}>|</Text>
          <TouchableOpacity onPress={() => i18n.changeLanguage('hi')}>
            <Text style={[styles.footerText, { color: langColor('hi') }]}>{t('common.hindi')}</Text>
          </TouchableOpacity>
          <Text style={styles.footerDivider}>|</Text>
          <TouchableOpacity onPress={() => i18n.changeLanguage('mr')}>
            <Text style={[styles.footerText, { color: langColor('mr') }]}>{t('common.marathi')}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.needHelpBox}>
          <Image source={require('../assets/headset-icon.png')} style={styles.needHelpIcon} resizeMode="cover" />
          <View>
            <Text style={[styles.footerText, { color: '#000000' }]}>{t('common.need_help')}</Text>
            <Text style={styles.needHelpSub}>{t('common.tap_for_assistance')}</Text>
          </View>
        </View>
      </View>

      {/* Ek hi dropdown modal sabhi combo/dropdown fields ke liye */}
      <Modal visible={!!selectFor} transparent animationType="fade" onRequestClose={() => setSelectFor(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectFor(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <ScrollView>
              {(selectFor?.options || []).map((o, i) => {
                const active = values[selectFor.id] === o
                return (
                  <Pressable
                    key={`${o}-${i}`}
                    style={[styles.optionRow, active && styles.optionRowActive]}
                    onPress={() => {
                      setValue(selectFor.id, o) // exact value save hoti hai, sirf display trim hota hai
                      setSelectFor(null)
                    }}
                  >
                    <Text style={[styles.optionText, active && styles.optionTextActive]}>{String(o).trim()}</Text>
                  </Pressable>
                )
              })}
            </ScrollView>
            {!!selectFor && !!values[selectFor.id] && (
              <Pressable
                style={styles.clearRow}
                onPress={() => {
                  setValue(selectFor.id, '')
                  setSelectFor(null)
                }}
              >
                <Text style={styles.clearText}>✕ Clear</Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Ek hi time picker sabhi Time / DateT fields ke liye */}
      <TimePickerModal
        visible={timeFor !== null}
        value={timeFor ? (isDateTimeField(timeFor) ? splitDT(values[timeFor]).tm : values[timeFor]) : ''}
        onClose={() => setTimeFor(null)}
        onSelect={(hhmm) => {
          if (timeFor) {
            setValue(timeFor, isDateTimeField(timeFor) ? joinDT(splitDT(values[timeFor]).d, hhmm) : hhmm)
          }
          setTimeFor(null)
        }}
        t={t}
      />

      {/* Ek hi calendar sabhi DateN / DateT fields ke liye (past, aaj aur future, sab chun sakte ho) */}
      <CalendarPicker
        visible={calendarFor !== null}
        mode="any"
        initialDate={calendarInitialDate}
        onClose={() => setCalendarFor(null)}
        onSelect={(date) => {
          if (calendarFor) {
            const ymd = toYMD(date)
            setValue(calendarFor, isDateTimeField(calendarFor) ? joinDT(ymd, splitDT(values[calendarFor]).tm) : ymd)
          }
          setCalendarFor(null)
        }}
      />
    </View>
  )
}

// ─── Styles ─────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },

  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 40,
    paddingVertical: 2,
  },
  headerLeft: { width: '20%' },
  logo: { width: 500, height: 80 },
  secureBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: TEAL,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  secureIcon: { width: 20, height: 20 },
  secureText: { fontSize: 16, fontWeight: '500', color: GREY },

  // Body
  body: { flex: 1, minHeight: 0, flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 5, gap: 16 },

  // Sidebar
  sidebar: {
    width: 'auto',
    paddingVertical: 20,
    paddingHorizontal: 16,
    backgroundColor: '#F9FFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#00A4A420',
    gap: 15,
  },
  sidebarTitle: { fontSize: 14, fontWeight: '700', color: INK, marginBottom: 12 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, position: 'relative', paddingVertical: 6 },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: BORDER,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
  stepCircleCompleted: { backgroundColor: TEAL, borderColor: TEAL },
  stepCircleCurrent: { backgroundColor: TEAL, borderColor: TEAL },
  stepNumber: { fontSize: 12, fontWeight: '600', color: MUTED },
  stepCheck: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  stepIcon: { width: 29, height: 29 },
  stepLabel: { fontSize: 15, fontWeight: '500', color: MUTED },
  stepLabelCompleted: { color: TEAL, fontWeight: '600' },
  stepLabelCurrent: { color: INK, fontWeight: '700' },
  stepSubLabel: { fontSize: 12, color: MUTED },
  connector: { position: 'absolute', left: 13, top: 34, width: 0.5, height: 40, backgroundColor: BORDER },
  connectorCompleted: { backgroundColor: TEAL },
  sidebarNote: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sidebarNoteIcon: { height: 18, width: 18 },
  sidebarNoteText: { fontSize: 11, color: GREY },

  // Form area (flex, koi fixed height / paddingRight nahi)
  formArea: { height: FORM_HEIGHT, paddingHorizontal: FORM_PAD, paddingRight: FORM_RIGHT },
  formHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 16 },
  formTitle: { fontSize: 24, fontWeight: '700', color: INK, marginBottom: 4 },
  formSubtitle: { fontSize: 14, fontWeight: '400', color: GREY },
  formSubtitleBold: { fontWeight: '700', color: INK },
  deptBadge: {
    maxWidth: 260,
    borderWidth: 1,
    borderColor: TEAL,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: '#F9FFFF',
  },
  deptBadgeText: { fontSize: 13, fontWeight: '600', color: TEAL },

  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14 },
  stateText: { fontSize: 16, fontWeight: '500', color: GREY },

  // Sections
  section: { paddingTop: 10, paddingBottom: 8 },
  sectionDivider: { borderTopWidth: 1, borderTopColor: LINE },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: TEAL },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: INK, letterSpacing: 0.4 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  fieldBox: { gap: 8 },
  label: { fontSize: 14, fontWeight: '600', color: INK },
  required: { color: TEAL, fontWeight: '700' },
  heading: { fontSize: 15, fontWeight: '700', color: INK },

  // Inputs
  input: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
    fontSize: 14,
    color: INK,
  },
  inputError: { borderColor: DANGER, borderWidth: 1.5 },
  multiline: { minHeight: 76, alignItems: 'flex-start' },
  inputText: { flex: 1, fontSize: 14, color: INK },
  placeholder: { color: MUTED },
  arrow: { fontSize: 16, color: MUTED, marginLeft: 8, marginTop: -4 },

  // Radio (chips, lambe options ke liye wrap hote hain)
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipRowError: { borderWidth: 1.5, borderColor: DANGER, borderRadius: 8, padding: 4 },
  chip: {
    minHeight: 42,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: TEAL, borderColor: TEAL },
  chipText: { fontSize: 15, fontWeight: '600', color: MUTED, textAlign: 'center' },
  chipTextActive: { color: '#ffffff', fontWeight: '700' },

  // Check
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 42 },
  checkBox: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  checkBoxOn: { backgroundColor: TEAL, borderColor: TEAL },
  checkMark: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  checkText: { flex: 1, fontSize: 14, fontWeight: '600', color: INK },
  checkList: { gap: 4 },
  dtRow: { flexDirection: 'row', gap: 8 },
  dtPart: { flex: 1 },

  // Time picker
  timeCard: { width: 420, backgroundColor: '#ffffff', borderRadius: 12, padding: 20, borderWidth: 1, borderColor: '#00A4A420' },
  timeTitle: { fontSize: 18, fontWeight: '700', color: INK, marginBottom: 12 },
  timeCols: { flexDirection: 'row', gap: 10, height: 240 },
  timeCol: { flex: 1, borderWidth: 1, borderColor: BORDER, borderRadius: 8 },
  ampmCol: { flex: 1, gap: 8 },
  timeItem: { height: ITEM_H, alignItems: 'center', justifyContent: 'center' },
  ampmItem: { borderWidth: 1, borderColor: BORDER, borderRadius: 8 },
  timeItemActive: { backgroundColor: TEAL },
  timeItemText: { fontSize: 18, fontWeight: '600', color: INK },
  timeItemTextActive: { color: '#ffffff', fontWeight: '700' },
  timeActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16 },

  // Dropdown modal
  modalBackdrop: { flex: 1, backgroundColor: '#00153280', justifyContent: 'center', alignItems: 'center', padding: 40 },
  modalCard: {
    width: '55%',
    maxWidth: 520,
    maxHeight: '75%',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#00A4A420',
  },
  optionRow: { paddingHorizontal: 20, paddingVertical: 15 },
  optionRowActive: { backgroundColor: '#F9FFFF' },
  optionText: { fontSize: 16, color: INK },
  optionTextActive: { color: TEAL, fontWeight: '700' },
  clearRow: { paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderTopColor: LINE },
  clearText: { fontSize: 14, fontWeight: '600', color: DANGER },

  // Action bar
  errorText: { color: DANGER, fontSize: 14, fontWeight: '600', paddingTop: 8 },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  skipText: { fontSize: 15, fontWeight: '500', color: MUTED },
  noteText: { flex: 1, fontSize: 12, color: GREY, textAlign: 'center' },
  primaryButton: {
    backgroundColor: TEAL,
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 32,
    minWidth: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonPressed: { opacity: 0.8 },
  primaryButtonDisabled: { backgroundColor: '#73737340' },
  primaryButtonText: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
  secondaryButton: {
    borderWidth: 1,
    borderColor: TEAL,
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 28,
    alignItems: 'center',
  },
  secondaryButtonText: { fontSize: 18, fontWeight: '700', color: TEAL },

  // Footer
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 40,
    paddingVertical: 20,
  },
  footerLeft: { flexDirection: 'row', alignItems: 'center', gap: 30 },
  footerLangActive: { flexDirection: 'row', alignItems: 'center', columnGap: 6 },
  footerIcon: { width: 24, height: 24 },
  footerText: { fontSize: 19, fontWeight: '700', color: '#000000' },
  footerDivider: { fontSize: 24, color: '#73737366' },
  needHelpBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ffffff',
    paddingHorizontal: 17,
    paddingVertical: 9,
    borderRadius: 10,
  },
  needHelpIcon: { width: 35, height: 35 },
  needHelpSub: { fontSize: 12, fontWeight: '500' },
})