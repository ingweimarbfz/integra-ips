import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MdAdd, MdDelete, MdErrorOutline, MdSave, MdNoteAlt } from 'react-icons/md'
import api, { errorMessage } from '../api/client'
import { Card, Modal, Spinner, Empty } from './ui'
import { toLocalInput } from './ManualDateTime'

// IIPS-040 · Notas de enfermería del traslado asistencial y de los eventos o emergencias (atención de primeros auxilios).
export const DISPOSITIONS = { traslado_ips: 'Trasladado a IPS', manejo_sitio: 'Manejo en el sitio', remitido: 'Remitido a consulta', desistimiento: 'Desistimiento voluntario', fallecido: 'Fallecido' }
export const EVENT_TYPES = ['Trauma', 'Clínico / enfermedad general', 'Gineco-obstétrico', 'Intoxicación', 'Quemadura', 'Accidente de tránsito', 'Psiquiátrico / crisis', 'Otro']
const STATUS = { borrador: ['Borrador', ''], firmada: ['Firmada', 'info'], aprobada: ['Firmada y aprobada', 'ok'] }
const VITALS = [['time', 'Hora', 'time'], ['ta', 'T.A. (mmHg)'], ['fc', 'F.C. (lpm)'], ['fr', 'F.R. (rpm)'], ['temp', 'T° (°C)'], ['spo2', 'SpO₂ (%)'], ['glucose', 'Glucometría'], ['glasgow', 'Glasgow'], ['pain', 'Dolor (0-10)']]
export const fmtDT = (v) => (v ? new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' }) : '—')

const List = ({ rows, onChange, cols, add, addLabel }) => (
  <div className="stack" style={{ gap: 6 }}>
    {rows.map((r, i) => (
      <div key={i} style={{ display: 'grid', gridTemplateColumns: `${cols.map((c) => c.w || '1fr').join(' ')} auto`, gap: 6 }}>
        {cols.map((c) => <input key={c.k} type={c.type || 'text'} value={r[c.k] ?? ''} placeholder={c.label} aria-label={c.label} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))} />)}
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Quitar" style={{ color: 'var(--bad)' }} onClick={() => onChange(rows.filter((_, j) => j !== i))}><MdDelete /></button>
      </div>
    ))}
    <button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...rows, add])}><MdAdd /> {addLabel}</button>
  </div>
)

export const NursingNoteForm = ({ kind, sourceId, initial, onClose, onSaved }) => {
  const [f, setF] = useState(null)
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (initial) { setF({ ...initial, attendedAt: toLocalInput(initial.attendedAt) }); return }
    api.get('/notas-enfermeria/nueva', { params: { tipo: kind, id: sourceId }, noCache: true })
      .then(({ data }) => setF({ eventType: '', background: '', vitals: [{ time: new Date().toTimeString().slice(0, 5) }], assessment: '', diagnoses: [], procedures: '', medications: '', evolution: '', outcome: '', receivingEntity: '', receivedBy: '', refusal: false, ...data, attendedAt: toLocalInput(data.attendedAt), patient: { docType: 'CC', ...(data.patient || {}) } }))
      .catch((e) => setError(errorMessage(e)))
  }, [kind, sourceId, initial])
  if (!f) return <Modal title="Nota de enfermería" onClose={onClose}>{error ? <div className="alert bad"><MdErrorOutline /><span>{error}</span></div> : <Spinner />}</Modal>
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setP = (k) => (e) => setF({ ...f, patient: { ...f.patient, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } })
  const save = async () => {
    setError(''); setSaving(true)
    try {
      const body = { ...f, kind, tripId: kind === 'traslado' ? sourceId : undefined, eventId: kind === 'evento' ? sourceId : undefined }
      const { data } = initial ? await api.put(`/notas-enfermeria/${initial.id}`, body) : await api.post('/notas-enfermeria', body)
      onSaved(data)
    } catch (e) { setError(errorMessage(e)); setSaving(false) }
  }
  return (
    <Modal title={initial ? `Editar ${initial.code}` : kind === 'traslado' ? 'Nota de enfermería · Traslado asistencial' : 'Nota de enfermería · Atención de primeros auxilios'} size="lg" onClose={onClose}
      footer={<><button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : <MdSave />} Guardar nota</button></>}>
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <h4 className="span-all" style={{ margin: 0 }}>Atención</h4>
        <div className="field"><label>Fecha y hora de la atención <span className="req">*</span></label><input type="datetime-local" value={f.attendedAt || ''} onChange={set('attendedAt')} /></div>
        <div className="field"><label>Lugar</label><input value={f.place || ''} onChange={set('place')} placeholder="Dirección o sitio de la atención" /></div>
        <div className="field"><label>Tipo de atención</label><select value={f.eventType || ''} onChange={set('eventType')}><option value="">Selecciona…</option>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>

        <h4 className="span-all" style={{ margin: '8px 0 0' }}>Paciente</h4>
        <div className="field"><label>Tipo de documento</label><select value={f.patient.docType || 'CC'} onChange={setP('docType')}>{['CC', 'TI', 'RC', 'CE', 'PA', 'PPT', 'MS', 'AS'].map((t) => <option key={t}>{t}</option>)}</select></div>
        <div className="field"><label>N° documento</label><input value={f.patient.docNumber || ''} onChange={setP('docNumber')} disabled={f.patient.unidentified} /><label className="switch" style={{ marginTop: 4 }}><input type="checkbox" checked={Boolean(f.patient.unidentified)} onChange={setP('unidentified')} /> Paciente no identificado</label></div>
        <div className="field"><label>Nombres <span className="req">*</span></label><input value={f.patient.names || ''} onChange={setP('names')} /></div>
        <div className="field"><label>Apellidos</label><input value={f.patient.surnames || ''} onChange={setP('surnames')} /></div>
        <div className="field"><label>Fecha de nacimiento</label><input type="date" value={f.patient.birthDate || ''} onChange={setP('birthDate')} /></div>
        <div className="field"><label>Edad (años)</label><input type="number" min="0" max="120" value={f.patient.age ?? ''} onChange={setP('age')} /></div>
        <div className="field"><label>Sexo</label><select value={f.patient.sex || ''} onChange={setP('sex')}><option value="">—</option><option value="F">Femenino</option><option value="M">Masculino</option><option value="I">Intersexual</option></select></div>
        <div className="field"><label>EPS / aseguradora</label><input value={f.patient.eps || ''} onChange={setP('eps')} /></div>
        <div className="field"><label>Régimen</label><select value={f.patient.regimen || ''} onChange={setP('regimen')}><option value="">—</option>{['contributivo', 'subsidiado', 'especial', 'no_afiliado', 'particular', 'soat'].map((r) => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}</select></div>
        <div className="field"><label>Teléfono</label><input value={f.patient.phone || ''} onChange={setP('phone')} /></div>
        <div className="field"><label>Acompañante</label><input value={f.patient.contactName || ''} onChange={setP('contactName')} /></div>
        <div className="field"><label>Teléfono del acompañante</label><input value={f.patient.contactPhone || ''} onChange={setP('contactPhone')} /></div>

        <h4 className="span-all" style={{ margin: '8px 0 0' }}>Valoración</h4>
        <div className="field span-all"><label>Motivo de consulta / qué le pasó <span className="req">*</span></label><textarea rows={2} value={f.reason || ''} onChange={set('reason')} placeholder="Lo que refiere el paciente o el acompañante, mecanismo del trauma…" /></div>
        <div className="field span-all"><label>Antecedentes y alergias</label><textarea rows={2} value={f.background || ''} onChange={set('background')} placeholder="Patológicos, farmacológicos, alergias, quirúrgicos…" /></div>
        <div className="field span-all"><label>Signos vitales</label>
          <List rows={f.vitals || []} onChange={(v) => setF({ ...f, vitals: v })} addLabel="Agregar toma" add={{ time: new Date().toTimeString().slice(0, 5) }}
            cols={VITALS.map(([k, l, type]) => ({ k, label: l, type, w: k === 'time' ? '96px' : '1fr' }))} /></div>
        <div className="field span-all"><label>Hallazgos al examen (valoración ABCDE)</label><textarea rows={3} value={f.assessment || ''} onChange={set('assessment')} placeholder="A: vía aérea… B: ventilación… C: circulación… D: neurológico… E: exposición…" /></div>
        <div className="field span-all"><label>Diagnóstico o impresión diagnóstica (CIE-10)</label>
          <List rows={f.diagnoses || []} onChange={(v) => setF({ ...f, diagnoses: v })} addLabel="Agregar diagnóstico" add={{ code: '', description: '' }}
            cols={[{ k: 'code', label: 'Código CIE-10', w: '130px' }, { k: 'description', label: 'Descripción', w: '3fr' }]} /></div>

        <h4 className="span-all" style={{ margin: '8px 0 0' }}>Manejo</h4>
        <div className="field span-all"><label>Procedimientos e intervenciones</label><textarea rows={2} value={f.procedures || ''} onChange={set('procedures')} placeholder="Inmovilización, curación, oxígeno, RCP…" /></div>
        <div className="field span-all"><label>Medicamentos administrados</label><textarea rows={2} value={f.medications || ''} onChange={set('medications')} placeholder="Medicamento, dosis, vía y hora" /></div>
        <div className="field span-all"><label>Insumos utilizados</label>
          <List rows={f.supplies || []} onChange={(v) => setF({ ...f, supplies: v })} addLabel="Agregar insumo" add={{ name: '', quantity: 1 }}
            cols={[{ k: 'name', label: 'Insumo', w: '3fr' }, { k: 'quantity', label: 'Cantidad', type: 'number', w: '100px' }, { k: 'lot', label: 'Lote', w: '1fr' }]} />
          <span className="hint">Se cargan los insumos ya registrados en el {kind === 'traslado' ? 'traslado (dotación de la ambulancia)' : 'evento'}; puedes ajustarlos.</span></div>
        <div className="field span-all"><label>Evolución / nota de enfermería</label><textarea rows={4} value={f.evolution || ''} onChange={set('evolution')} placeholder="Narración secuencial de la atención y la respuesta del paciente" /></div>

        <h4 className="span-all" style={{ margin: '8px 0 0' }}>Egreso</h4>
        <div className="field"><label>Destino del paciente</label><select value={f.disposition || ''} onChange={set('disposition')}><option value="">Selecciona…</option>{Object.entries(DISPOSITIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label>Condición al egreso</label><input value={f.outcome || ''} onChange={set('outcome')} placeholder="Estable, consciente, orientado…" /></div>
        {f.disposition === 'traslado_ips' && <>
          <div className="field"><label>IPS que recibe <span className="req">*</span></label><input value={f.receivingEntity || ''} onChange={set('receivingEntity')} /></div>
          <div className="field"><label>Profesional que recibe</label><input value={f.receivedBy || ''} onChange={set('receivedBy')} /></div>
        </>}
        <div className="field span-all"><label className="switch"><input type="checkbox" checked={Boolean(f.refusal)} onChange={set('refusal')} /> El paciente desiste o rechaza la atención o el traslado (dejar constancia)</label></div>
      </div>
      {error && <div className="alert bad" style={{ marginTop: 14 }}><MdErrorOutline /><span>{error}</span></div>}
    </Modal>
  )
}

// Tarjeta con las notas de un traslado o de un evento.
export const NursingNotesCard = ({ kind, sourceId, canCreate = true }) => {
  const [rows, setRows] = useState(null)
  const [creating, setCreating] = useState(false)
  const [allowed, setAllowed] = useState(false)
  useEffect(() => { api.get('/notas-enfermeria-permiso', { params: { tipo: kind, id: sourceId }, noCache: true }).then(({ data }) => setAllowed(data.canCreate)).catch(() => setAllowed(false)) }, [kind, sourceId])
  const load = useCallback(() => api.get('/notas-enfermeria', { params: kind === 'traslado' ? { traslado: sourceId } : { evento: sourceId }, noCache: true }).then(({ data }) => setRows(data)).catch(() => setRows([])), [kind, sourceId])
  useEffect(() => { load() }, [load])
  return (
    <Card className="no-print" title="Notas de enfermería" icon={<MdNoteAlt style={{ color: 'var(--brand)' }} />}
      subtitle={kind === 'traslado' ? 'Registro de la atención del paciente durante el traslado' : 'Una nota por cada paciente atendido (historia de atención de primeros auxilios)'}
      actions={canCreate && allowed && <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}><MdAdd /> Nueva nota</button>}>
      {!allowed && <p className="hint" style={{ margin: '0 0 8px' }}>{kind === 'traslado' ? 'Las hace el conductor o la tripulación del traslado (auxiliar, médico).' : 'Las hace el coordinador o el personal que autorice para la atención (botón «Autorizar atención» en el personal del evento).'}</p>}
      {!rows ? <Spinner /> : rows.length === 0 ? <Empty icon={<MdNoteAlt />}>Aún no hay notas de enfermería.</Empty> : (
        <ul className="list">{rows.map((n) => (
          <li key={n.id}><div className="grow"><strong><Link to={`/notas-enfermeria/${n.id}`}>{n.code}</Link> · {[n.patient.names, n.patient.surnames].filter(Boolean).join(' ')}</strong>
            <span>{fmtDT(n.attendedAt)} · {n.diagnoses?.[0]?.description || n.reason?.slice(0, 60)}{n.author ? ` · ${n.author.fullName}` : ''}</span></div>
            <span className={`badge ${STATUS[n.status][1]}`}>{STATUS[n.status][0]}</span></li>
        ))}</ul>
      )}
      {creating && <NursingNoteForm kind={kind} sourceId={sourceId} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load() }} />}
    </Card>
  )
}
