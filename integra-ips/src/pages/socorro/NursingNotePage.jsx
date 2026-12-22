import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MdArrowBack, MdPrint, MdEdit, MdDraw, MdDelete, MdErrorOutline, MdVerified } from 'react-icons/md'
import api, { errorMessage } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { Spinner, useToast } from '../../components/ui'
import { NursingNoteForm, fmtDT } from '../../components/NursingNotes'
import '../../components/cytology.css'
import { pl } from '../../utils/format'

// IIPS-040 · Nota de enfermería: vista para imprimir o guardar como PDF, firmada por quien atendió y por el director del área.
const F = ({ label, children, wide }) => <div className="cy-field" style={wide ? { gridColumn: '1 / -1' } : undefined}><span className="cy-field-label">{label}</span><span className="cy-field-value">{children || '—'}</span></div>
const Text = ({ title, children }) => (children ? <section className="cy-section"><h3 className="cy-section-title">{title}</h3><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{children}</p></section> : null)
const SEX = { F: 'Femenino', M: 'Masculino', I: 'Intersexual' }

const NursingNotePage = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { logo, settings } = useSettings()
  const [toast, toastNode] = useToast()
  const [n, setN] = useState(null)
  const [director, setDirector] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState('')
  const load = useCallback(() => api.get(`/notas-enfermeria/${id}`, { noCache: true }).then(({ data }) => setN(data)).catch((e) => setError(errorMessage(e))), [id])
  useEffect(() => { load(); api.get('/notas-enfermeria-director').then(({ data }) => setDirector(data)).catch(() => {}) }, [load])
  useEffect(() => { if (n) { const t = document.title; document.title = `Nota_enfermeria_${n.code}`; return () => { document.title = t } } }, [n])
  if (error) return <div className="alert bad"><MdErrorOutline /><span>{error}</span></div>
  if (!n) return <div className="splash" style={{ minHeight: 300 }}><Spinner /></div>
  const act = async (path, msg) => { setBusy(path); try { const { data } = await api.post(`/notas-enfermeria/${n.id}/${path}`); setN(data); toast(msg) } catch (e) { toast(errorMessage(e), 'bad') } finally { setBusy('') } }
  const remove = async () => { try { await api.delete(`/notas-enfermeria/${n.id}`); navigate(-1) } catch (e) { toast(errorMessage(e), 'bad') } }
  const p = n.patient
  const back = n.trip ? `/socorro/vehiculos/reportes/${n.trip.id}` : n.event ? `/socorro/${n.event.area === 'educacion' ? 'educacion' : 'eventos'}/${n.event.id}` : '/'
  const canDirector = n.status === 'firmada' && (user.role === 'administrador' || director?.userId === user.id)
  return (
    <div className="cy-detail-page">
      <div className="cy-toolbar no-print" style={{ flexWrap: 'wrap', gap: 8 }}>
        <Link to={back} className="btn btn-outline"><MdArrowBack /> {n.trip ? `Traslado ${n.trip.code}` : n.event ? `Evento ${n.event.code}` : 'Volver'}</Link>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {n.status === 'borrador' && n.author?.id === user.id && <button type="button" className="btn btn-ghost" style={{ color: 'var(--bad)' }} onClick={remove}><MdDelete /> Eliminar</button>}
          {n.status === 'borrador' && (n.author?.id === user.id || user.role === 'administrador') && <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><MdEdit /> Editar</button>}
          {n.status === 'borrador' && n.author?.id === user.id && <button type="button" className="btn btn-primary" disabled={busy === 'firmar'} onClick={() => act('firmar', 'Nota firmada')}>{busy === 'firmar' ? <Spinner /> : <MdDraw />} Firmar nota</button>}
          {canDirector && <button type="button" className="btn btn-primary" disabled={busy === 'firmar-director'} onClick={() => act('firmar-director', 'Nota aprobada por la dirección')}>{busy === 'firmar-director' ? <Spinner /> : <MdVerified />} Firmar como director</button>}
          <button type="button" className="btn btn-outline" onClick={() => window.print()}><MdPrint /> Imprimir / Guardar PDF</button>
        </div>
      </div>
      {n.status === 'borrador' && <div className="alert info no-print" style={{ maxWidth: '216mm', margin: '0 auto 12px' }}><MdDraw /><span>Borrador: revisa la nota y fírmala. Una vez firmada no se modifica; si hace falta algo, se agrega en una nota nueva.</span></div>}
      <article className="cy-sheet ev-sheet">
        <header className="cy-sheet-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <img src={logo} alt={settings.ipsName} style={{ maxHeight: 56 }} />
          <div style={{ textAlign: 'right' }}><h2 style={{ margin: 0 }}>Nota de enfermería {n.code}</h2><small>{n.kind === 'traslado' ? 'Traslado asistencial' : 'Atención de primeros auxilios · eventos y emergencias'}{n.trip ? ` · ${n.trip.code} · Móvil ${n.trip.movil}` : ''}{n.event ? ` · ${n.event.code}` : ''}</small></div>
        </header>
        <section className="cy-section">
          <h3 className="cy-section-title">Atención</h3>
          <div className="cy-grid"><F label="Fecha y hora">{fmtDT(n.attendedAt)}</F><F label="Lugar">{n.place}</F><F label="Tipo de atención">{n.eventType}</F><F label="Sede">{n.siteName}</F></div>
        </section>
        <section className="cy-section">
          <h3 className="cy-section-title">Paciente</h3>
          <div className="cy-grid">
            <F label="Nombre">{[p.names, p.surnames].filter(Boolean).join(' ')}</F><F label="Documento">{p.unidentified ? 'No identificado' : `${p.docType || ''} ${p.docNumber || ''}`}</F>
            <F label="Edad / nacimiento">{[p.age != null ? `${pl(p.age, 'año', 'años')}` : null, p.birthDate?.split('-').reverse().join('/')].filter(Boolean).join(' · ')}</F><F label="Sexo">{SEX[p.sex]}</F>
            <F label="EPS / régimen">{[p.eps, p.regimen?.replace('_', ' ')].filter(Boolean).join(' · ')}</F><F label="Teléfono">{p.phone}</F>
            <F label="Acompañante">{[p.contactName, p.contactPhone].filter(Boolean).join(' · ')}</F>
          </div>
        </section>
        <Text title="Motivo de consulta">{n.reason}</Text>
        <Text title="Antecedentes y alergias">{n.background}</Text>
        {n.vitals.length > 0 && (
          <section className="cy-section ev-table-section"><h3 className="cy-section-title">Signos vitales</h3>
            <table className="ev-table"><thead><tr><th>Hora</th><th>T.A.</th><th>F.C.</th><th>F.R.</th><th>T°</th><th>SpO₂</th><th>Gluc.</th><th>Glasgow</th><th>Dolor</th></tr></thead>
              <tbody>{n.vitals.map((v, i) => <tr key={i}>{['time', 'ta', 'fc', 'fr', 'temp', 'spo2', 'glucose', 'glasgow', 'pain'].map((k) => <td key={k}>{v[k] || '—'}</td>)}</tr>)}</tbody></table>
          </section>
        )}
        <Text title="Hallazgos al examen">{n.assessment}</Text>
        {n.diagnoses.length > 0 && (
          <section className="cy-section ev-table-section"><h3 className="cy-section-title">Diagnóstico / impresión diagnóstica</h3>
            <table className="ev-table"><thead><tr><th style={{ width: 120 }}>CIE-10</th><th>Descripción</th></tr></thead><tbody>{n.diagnoses.map((d, i) => <tr key={i}><td>{d.code || '—'}</td><td>{d.description}</td></tr>)}</tbody></table>
          </section>
        )}
        <Text title="Procedimientos e intervenciones">{n.procedures}</Text>
        <Text title="Medicamentos administrados">{n.medications}</Text>
        {n.supplies.length > 0 && (
          <section className="cy-section ev-table-section"><h3 className="cy-section-title">Insumos utilizados</h3>
            <table className="ev-table"><thead><tr><th>Insumo</th><th>Lote</th><th>Cantidad</th></tr></thead><tbody>{n.supplies.map((s, i) => <tr key={i}><td>{s.name}</td><td>{s.lot || '—'}</td><td>{s.quantity ?? '—'} {s.unit || ''}</td></tr>)}</tbody></table>
          </section>
        )}
        <Text title="Evolución">{n.evolution}</Text>
        <section className="cy-section">
          <h3 className="cy-section-title">Egreso</h3>
          <div className="cy-grid"><F label="Destino">{n.dispositionLabel}</F><F label="Condición al egreso">{n.outcome}</F>{n.receivingEntity && <F label="IPS que recibe">{n.receivingEntity}</F>}{n.receivedBy && <F label="Recibe">{n.receivedBy}</F>}</div>
          {n.refusal && <p style={{ margin: '8px 0 0' }}><b>Constancia:</b> el paciente desiste o rechaza la atención o el traslado.</p>}
        </section>
        <section className="cy-signatures" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="sig-block"><div className="sig-img">{n.author?.signedAt && <img src={n.author.signatureUrl} alt={`Firma de ${n.author.fullName}`} />}</div><span className="cy-sign-line" />
            <strong>{n.author?.fullName || ' '}</strong><span className="cy-field-label">Elaboró · quien atendió</span>
            {n.author?.signedAt ? <span className="sig-meta">Firmado digitalmente{n.author.identification ? ` · CC ${n.author.identification}` : ''} · {fmtDT(n.author.signedAt)}</span> : <span className="sig-meta no-print">Pendiente de firma</span>}</div>
          <div className="sig-block"><div className="sig-img">{n.director && <img src={n.director.signatureUrl} alt={`Firma de ${n.director.fullName}`} />}</div><span className="cy-sign-line" />
            <strong>{n.director?.fullName || director?.name || ' '}</strong><span className="cy-field-label">Revisó · Dirección de Gestión del Riesgo</span>
            {n.director ? <span className="sig-meta">Firmado digitalmente{n.director.identification ? ` · CC ${n.director.identification}` : ''} · {fmtDT(n.director.signedAt)}</span> : <span className="sig-meta no-print">{n.status === 'borrador' ? 'Firma después de quien atendió' : 'Pendiente de firma'}</span>}</div>
        </section>
        <footer className="cy-sheet-footer"><span>{settings.ipsName} · Registro de atención (Res. 1995 de 1999)</span><span>{n.code}</span></footer>
      </article>
      {editing && <NursingNoteForm kind={n.kind} sourceId={n.trip?.id || n.event?.id} initial={n} onClose={() => setEditing(false)} onSaved={(d) => { setEditing(false); setN(d); toast('Nota actualizada') }} />}
      {toastNode}
    </div>
  )
}

export default NursingNotePage
