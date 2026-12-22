import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MdAdd, MdEdit, MdDelete, MdPrint, MdArrowBack, MdErrorOutline, MdSave, MdEventNote, MdPlayArrow, MdSend, MdCheckCircle, MdCancel, MdRestore, MdReceiptLong, MdSearch, MdLinkOff } from 'react-icons/md'
import api, { errorMessage } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { PageHead, Card, Modal, Empty, Spinner, useToast } from '../../components/ui'
import { PersonLookup, fmtDateTime } from './common'
import { toLocalInput } from '../../components/ManualDateTime'
import { inPlan } from '../../utils/permissions'
import '../../components/cytology.css'
import '../facturacion/facturacion.css'

// IIPS-025 · Eventos previos: programación de servicios, actividades de educación y traslados que un cliente
// contrata con anticipación. Generan la cotización y luego se cargan en el evento o traslado real.
const TONE = { borrador: '', cotizado: 'info', aprobado: 'ok', ejecutado: 'navy', cancelado: 'bad' }
const money = (n) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(n) || 0)
const EMPTY = { area: 'socorro', name: '', description: '', place: '', siteId: '', startsAt: '', endsAt: '', attendees: '', client: { name: '', nit: '', contact: '', phone: '', email: '' }, coordinatorId: null, needsDriver: false, vehicles: [], personnel: [], elements: [], priceItems: [], notes: '', validUntil: '' }

const Rows = ({ label, rows, onChange, cols, empty, add }) => (
  <div className="field span-all">
    <label>{label}</label>
    {rows.length === 0 && <span className="hint">{empty}</span>}
    {rows.map((r, i) => (
      <div key={i} style={{ display: 'grid', gridTemplateColumns: `${cols.map((c) => c.w || '1fr').join(' ')} auto`, gap: 6, marginBottom: 6 }}>
        {cols.map((c) => c.options
          ? <select key={c.k} value={r[c.k] ?? ''} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))} aria-label={c.label}>{c.blank && <option value="">{c.blank}</option>}{Object.entries(c.options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          : <input key={c.k} type={c.type || 'text'} min={c.type === 'number' ? 0 : undefined} value={r[c.k] ?? ''} placeholder={c.label} aria-label={c.label} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))} />)}
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Quitar" style={{ color: 'var(--bad)' }} onClick={() => onChange(rows.filter((_, j) => j !== i))}><MdDelete /></button>
      </div>
    ))}
    <button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...rows, add])}><MdAdd /> Agregar</button>
  </div>
)

// IIPS-040 · Conceptos de la cotización: cantidad × valor unitario = total de cada ítem (2 horas de ambulancia, 6 voluntarios…).
const UNITS = { servicio: ['servicio', 'servicios'], hora: ['hora', 'horas'], voluntario: ['voluntario', 'voluntarios'], persona: ['persona', 'personas'], dia: ['día', 'días'], jornada: ['jornada', 'jornadas'], km: ['km', 'km'], unidad: ['unidad', 'unidades'] }
export const unitLabel = (u, q) => { const l = UNITS[u]; if (!l) return ''; return Number(q) === 1 ? l[0] : l[1] }
const hoursBetween = (a, b) => { if (!a || !b) return 0; const h = (new Date(b) - new Date(a)) / 3600000; return h > 0 ? Math.ceil(h * 2) / 2 : 0 }
const PriceRows = ({ rows, onChange, form }) => {
  const upd = (i, k, v) => onChange(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  // Sugerencias a partir de los recursos y el horario del evento (el valor unitario lo escribe quien cotiza).
  const suggest = () => {
    const hours = hoursBetween(form.startsAt, form.endsAt)
    const vols = form.personnel.reduce((a, x) => a + (Number(x.quantity) || 0), 0)
    const out = []
    for (const v of form.vehicles) if (Number(v.quantity) > 0) out.push({ concept: v.type === 'otro' ? 'Servicio de vehículo' : `Servicio de ambulancia ${v.type}`, quantity: (hours || 1) * Number(v.quantity), unit: hours ? 'hora' : 'servicio', unitPrice: '' })
    if (vols) out.push({ concept: 'Personal voluntario', quantity: vols, unit: 'voluntario', unitPrice: '' })
    const have = new Set(rows.map((r) => (r.concept || '').toLowerCase()))
    onChange([...rows, ...out.filter((x) => !have.has(x.concept.toLowerCase()))])
  }
  return (
    <div className="field span-all">
      <label>Conceptos</label>
      {rows.length === 0 ? <span className="hint">Agrega cada concepto con su cantidad, unidad y valor unitario. Ej. 4 horas de ambulancia TAB, 6 voluntarios.</span> : (
        <div className="price-rows">
          <div className="price-row price-head"><span>Concepto</span><span>Cantidad</span><span>Unidad</span><span>Valor unitario</span><span className="num">Total</span><span /></div>
          {rows.map((r, i) => (
            <div key={i} className="price-row">
              <input value={r.concept ?? ''} onChange={(e) => upd(i, 'concept', e.target.value)} placeholder="Concepto" aria-label="Concepto" />
              <input type="number" min="0" step="0.5" value={r.quantity ?? ''} onChange={(e) => upd(i, 'quantity', e.target.value)} aria-label="Cantidad" />
              <select value={r.unit || 'servicio'} onChange={(e) => upd(i, 'unit', e.target.value)} aria-label="Unidad">{Object.entries(UNITS).map(([k, l]) => <option key={k} value={k}>{(Number(r.quantity) === 1 ? l[0] : l[1]).replace(/^./, (c) => c.toUpperCase())}</option>)}</select>
              <input type="number" min="0" step="100" value={r.unitPrice ?? ''} onChange={(e) => upd(i, 'unitPrice', e.target.value)} placeholder="Valor unitario" aria-label="Valor unitario" />
              <strong className="num">{money((Number(r.quantity) || 0) * (Number(r.unitPrice) || 0))}</strong>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Quitar" style={{ color: 'var(--bad)' }} onClick={() => onChange(rows.filter((_, j) => j !== i))}><MdDelete /></button>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange([...rows, { concept: '', quantity: 1, unit: 'servicio', unitPrice: '' }])}><MdAdd /> Agregar concepto</button>
        {(form.vehicles.length > 0 || form.personnel.length > 0) && <button type="button" className="btn btn-ghost btn-sm" onClick={suggest}>Sugerir desde los recursos</button>}
      </div>
    </div>
  )
}

const clientPersonnel = (list) => Object.values((list || []).reduce((acc, x) => { const k = (x.role || 'Voluntario').trim(); acc[k] = acc[k] || { role: k, quantity: 0 }; acc[k].quantity += Number(x.quantity) || 0; return acc }, {}))

export const PlannedForm = ({ initial, onClose, onSaved }) => {
  const { user } = useAuth()
  const editing = Boolean(initial?.id)
  const [cat, setCat] = useState(null)
  const [sites, setSites] = useState([])
  const [f, setF] = useState(() => (editing ? {
    ...EMPTY, ...initial, siteId: initial.siteId || '', startsAt: toLocalInput(initial.startsAt) || '', endsAt: toLocalInput(initial.endsAt) || '', attendees: initial.attendees ?? '',
    coordinatorId: initial.coordinator?.id || null, priceItems: initial.priceItems.map(({ total, ...x }) => x), validUntil: initial.validUntil || ''
  } : { ...EMPTY }))
  const [coordinator, setCoordinator] = useState(initial?.coordinator || null)
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false)
  useEffect(() => {
    api.get('/eventos-previos/catalogos').then(({ data }) => setCat(data)).catch(() => {})
    if (user.role === 'administrador') api.get('/sedes', { params: { sede: undefined } }).then(({ data }) => setSites(data)).catch(() => {})
  }, [user.role])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setC = (k) => (e) => setF({ ...f, client: { ...f.client, [k]: e.target.value } })
  const total = f.priceItems.reduce((a, x) => a + (Number(x.quantity) || 0) * (Number(x.unitPrice) || 0), 0)
  const submit = async (status) => {
    setError('')
    if (!f.name.trim()) return setError('Escribe el nombre de la actividad.')
    if (!f.startsAt) return setError('Indica la fecha y hora de inicio.')
    setSaving(true)
    try {
      const body = { ...f, coordinatorId: coordinator?.id || null, status }
      const { data } = editing ? await api.put(`/eventos-previos/${initial.id}`, body) : await api.post('/eventos-previos', body)
      onSaved(data)
    } catch (e) { setError(errorMessage(e)); setSaving(false) }
  }
  if (!cat) return <Modal title="Evento programado" onClose={onClose}><Spinner /></Modal>
  return (
    <Modal title={editing ? `Editar ${initial.code}` : 'Nuevo evento programado'} size="lg" onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
        {!editing && <button type="button" className="btn btn-outline" onClick={() => submit('borrador')} disabled={saving}><MdSave /> Guardar borrador</button>}
        <button type="button" className="btn btn-primary" onClick={() => submit('cotizado')} disabled={saving}>{saving ? <Spinner /> : editing ? <MdSave /> : <MdSend />} {editing ? 'Guardar cambios' : 'Guardar y cotizar'}</button>
      </>}>
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <div className="field span-all"><label>Tipo <span className="req">*</span></label>
          <div className="module-switch inline">{Object.entries(cat.areas).map(([k, l]) => <button key={k} type="button" className={f.area === k ? 'on' : ''} onClick={() => setF({ ...f, area: k })}>{l}</button>)}</div></div>
        <div className="field span-all"><label>Actividad <span className="req">*</span></label><input value={f.name} onChange={set('name')} placeholder="Ej. Cubrimiento médico del Festival Vallenato" maxLength={160} /></div>
        <div className="field span-all"><label>Descripción</label><textarea rows={2} value={f.description} onChange={set('description')} placeholder="Qué se hará, condiciones, horarios por jornada…" /></div>
        <div className="field"><label>Inicio <span className="req">*</span></label><input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></div>
        <div className="field"><label>Terminación</label><input type="datetime-local" value={f.endsAt} onChange={set('endsAt')} min={f.startsAt || undefined} /></div>
        <div className="field"><label>Lugar</label><input value={f.place} onChange={set('place')} placeholder="Dirección o sitio" /></div>
        <div className="field"><label>Personas que se atienden o asisten</label><input type="number" min="0" value={f.attendees} onChange={set('attendees')} /></div>
        {user.role === 'administrador' && <div className="field"><label>Sede</label><select value={f.siteId} onChange={set('siteId')}><option value="">Sin sede definida</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
        <div className="field"><label className="switch" style={{ marginTop: 26 }}><input type="checkbox" checked={f.needsDriver} onChange={set('needsDriver')} /> Requiere conductor</label></div>

        <h4 className="span-all" style={{ margin: '8px 0 0' }}>Cliente</h4>
        <div className="field"><label>Empresa o persona</label><input value={f.client.name} onChange={setC('name')} /></div>
        <div className="field"><label>NIT / documento</label><input value={f.client.nit} onChange={setC('nit')} /></div>
        <div className="field"><label>Contacto</label><input value={f.client.contact} onChange={setC('contact')} /></div>
        <div className="field"><label>Teléfono</label><input value={f.client.phone} onChange={setC('phone')} /></div>
        <div className="field span-all"><label>Correo</label><input type="email" value={f.client.email} onChange={setC('email')} /></div>

        <h4 className="span-all" style={{ margin: '8px 0 0' }}>Personal, vehículos y elementos</h4>
        <div className="span-all">{coordinator ? <div className="picked-user"><span>Coordinador: <b>{coordinator.fullName}</b></span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setCoordinator(null)}>Cambiar</button></div> : <PersonLookup label="Coordinador de la actividad (carnet o documento)" onFound={setCoordinator} />}</div>
        <Rows label="Personal requerido" rows={f.personnel} onChange={(v) => setF({ ...f, personnel: v })} empty="Ej. 6 voluntarios de Socorrismo, 1 médico."
          cols={[{ k: 'role', label: 'Cargo (voluntario, médico, auxiliar…)', w: '2fr' }, { k: 'agrupacion', label: 'Agrupación', options: Object.fromEntries(cat.agrupaciones.map((a) => [a, a])), blank: 'Cualquier agrupación' }, { k: 'quantity', label: 'Cantidad', type: 'number', w: '90px' }]} add={{ role: 'Voluntario', agrupacion: '', quantity: 1 }} />
        <Rows label="Vehículos" rows={f.vehicles} onChange={(v) => setF({ ...f, vehicles: v })} empty="Ambulancias TAB/TAM u otros vehículos."
          cols={[{ k: 'type', label: 'Tipo', options: cat.vehicleTypes }, { k: 'quantity', label: 'Cantidad', type: 'number', w: '90px' }, { k: 'notes', label: 'Observación', w: '2fr' }]} add={{ type: 'TAB', quantity: 1, notes: '' }} />
        <Rows label="Elementos que requiere" rows={f.elements} onChange={(v) => setF({ ...f, elements: v })} empty="Ej. 2 camillas, 1 botiquín tipo A, 1 carpa."
          cols={[{ k: 'name', label: 'Elemento', w: '2fr' }, { k: 'quantity', label: 'Cantidad', type: 'number', w: '90px' }]} add={{ name: '', quantity: 1 }} />

        <h4 className="span-all" style={{ margin: '8px 0 0' }}>Cotización</h4>
        <PriceRows rows={f.priceItems} onChange={(v) => setF({ ...f, priceItems: v })} form={f} />
        <div className="field"><label>Válida hasta</label><input type="date" value={f.validUntil} onChange={set('validUntil')} /></div>
        <div className="field"><label>Total</label><input value={money(total)} readOnly /></div>
        <div className="field span-all"><label>Notas y condiciones</label><textarea rows={2} value={f.notes} onChange={set('notes')} placeholder="Forma de pago, qué incluye, qué no incluye…" /></div>
      </div>
      {error && <div className="alert bad" style={{ marginTop: 14 }}><MdErrorOutline /><span>{error}</span></div>}
    </Modal>
  )
}

export const PlannedEventsPage = () => {
  const [toast, toastNode] = useToast()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState({ area: '', estado: '' })
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()
  const load = useCallback(() => api.get('/eventos-previos', { params: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), noCache: true }).then(({ data }) => setRows(data)).catch((e) => setError(errorMessage(e))), [filters])
  useEffect(() => { load() }, [load])
  const AREAS = { socorro: 'Gestión del riesgo', educacion: 'Educación', traslado: 'Traslado' }
  return (
    <>
      <PageHead title="Eventos programados" subtitle="Servicios, actividades de educación y traslados que los clientes contratan con anticipación, con su cotización.">
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><MdAdd /> Programar evento</button>
      </PageHead>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <select value={filters.area} onChange={(e) => setFilters({ ...filters, area: e.target.value })} aria-label="Tipo"><option value="">Todos los tipos</option>{Object.entries(AREAS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={filters.estado} onChange={(e) => setFilters({ ...filters, estado: e.target.value })} aria-label="Estado"><option value="">Todos los estados</option>{['borrador', 'cotizado', 'aprobado', 'ejecutado', 'cancelado'].map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</select>
      </div>
      {error && <div className="alert bad" style={{ marginBottom: 16 }}><MdErrorOutline /><span>{error}</span></div>}
      <Card flush>
        {!rows ? <div className="splash" style={{ minHeight: 160 }}><Spinner /></div> : rows.length === 0 ? <Empty icon={<MdEventNote />}>No hay eventos programados.</Empty> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Código</th><th>Actividad</th><th>Tipo</th><th>Inicio</th><th>Cliente</th><th className="num">Personal</th><th className="num">Total</th><th>Estado</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/socorro/programacion/${r.id}`)}>
                <td><strong style={{ color: 'var(--ink)' }}>{r.code}</strong></td><td>{r.name}<div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{r.place || ''}</div></td>
                <td>{AREAS[r.area]}</td><td>{fmtDateTime(r.startsAt)}</td><td>{r.client.name || '—'}</td><td className="num">{r.volunteersTotal || '—'}</td><td className="num">{r.total ? money(r.total) : '—'}</td>
                <td><span className={`badge ${TONE[r.status]}`}>{r.statusLabel}</span></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
      {creating && <PlannedForm onClose={() => setCreating(false)} onSaved={(d) => { setCreating(false); toast('Evento programado'); navigate(`/socorro/programacion/${d.id}`) }} />}
      {toastNode}
    </>
  )
}

// Detalle y cotización imprimible.
// IIPS-038 · Factura del evento. Con Facturación activa se busca la factura hecha en Facturación → Servicios
// facturables (por N° de factura o NIT del cliente); sin el módulo, se escribe el N° de la factura del otro sistema.
const EventInvoice = ({ p, onChange }) => {
  const { user } = useAuth()
  const billingOn = inPlan(user, 'facturacion')
  const [toast, toastNode] = useToast()
  const [q, setQ] = useState(p.client?.nit || '')
  const [number, setNumber] = useState('')
  const [results, setResults] = useState(null)
  const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const [changing, setChanging] = useState(false)
  const search = async () => {
    setError(''); setBusy(true)
    try { const { data } = await api.get('/eventos-previos-facturas', { params: { q } }); setResults(data) } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  const save = async (body) => {
    setError(''); setBusy(true)
    try { const { data } = await api.put(`/eventos-previos/${p.id}/factura`, body); onChange(data); setChanging(false); setResults(null); setNumber(''); toast('Factura asociada al evento') } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  const unlink = async () => { try { const { data } = await api.delete(`/eventos-previos/${p.id}/factura`); onChange(data); toast('Factura desvinculada') } catch (e) { toast(errorMessage(e), 'bad') } }
  if (!['cotizado', 'aprobado', 'ejecutado'].includes(p.status)) return null
  return (
    <Card className="no-print" title="Factura del evento" icon={<MdReceiptLong style={{ color: 'var(--brand)' }} />}
      subtitle={billingOn ? 'Factúralo en Facturación → Servicios facturables y busca aquí la factura por su número o por el NIT del cliente.' : 'La facturación se lleva en otro sistema: escribe el N° de la factura para dejar la relación.'}>
      {p.invoice && !changing ? (
        <div className="invoice-picked">
          <div><span className="cy-field-label">Factura</span><strong>{p.invoice.number}</strong><span className="hint">{p.invoice.external ? 'Sistema externo' : 'Facturación del sistema'}</span></div>
          {p.invoice.payer && <div><span className="cy-field-label">Pagó</span><strong>{p.invoice.payer}</strong></div>}
          {p.invoice.total != null && <div><span className="cy-field-label">Valor facturado</span><strong>{money(p.invoice.total)}</strong>{p.invoice.total !== p.total && <span className="hint">Cotizado: {money(p.total)}</span>}</div>}
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setChanging(true)}>Cambiar</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={unlink}><MdLinkOff /> Quitar</button>
          </div>
        </div>
      ) : billingOn ? (
        <div className="stack" style={{ gap: 10 }}>
          <div className="invoice-search">
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search() } }} placeholder="N° de factura (FV-…) o NIT / documento del cliente" aria-label="Buscar factura" />
            <button type="button" className="btn btn-primary" onClick={search} disabled={q.trim().length < 3 || busy}>{busy ? <Spinner /> : <MdSearch />} Buscar factura</button>
          </div>
          {results && results.length === 0 && <div className="alert warn" style={{ margin: 0 }}><MdErrorOutline /><span>No hay facturas para “{q}”. <Link to="/facturacion/servicios">Facturar en Servicios facturables</Link>.</span></div>}
          {results?.length > 0 && (
            <ul className="list">{results.map((x) => (
              <li key={x.id}><div className="grow"><strong>{x.number} · {x.payer || 'Sin cliente'}</strong><span>{x.date?.split('-').reverse().join('/')} · {x.service}{x.description ? ` · ${x.description}` : ''} · {money(x.total)}{x.usedBy ? ` · ya está en ${x.usedBy}` : ''}{x.linkedElsewhere ? ' · usada en otro servicio' : ''}</span></div>
                <button type="button" className="btn btn-outline btn-sm" disabled={busy || Boolean(x.usedBy && x.usedBy !== p.code) || x.linkedElsewhere} onClick={() => save({ chargeId: x.id })}>Usar</button></li>
            ))}</ul>
          )}
          {changing && <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setChanging(false)}>Cancelar</button>}
        </div>
      ) : (
        <div className="invoice-search">
          <input className="input" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={40} placeholder="N° de la factura en tu sistema" aria-label="Número de factura" />
          <button type="button" className="btn btn-primary" onClick={() => save({ invoiceNumber: number })} disabled={!number.trim() || busy}>{busy ? <Spinner /> : <MdSave />} Guardar</button>
          {changing && <button type="button" className="btn btn-ghost" onClick={() => setChanging(false)}>Cancelar</button>}
        </div>
      )}
      {error && <div className="alert bad" style={{ margin: '10px 0 0' }}><MdErrorOutline /><span>{error}</span></div>}
      {toastNode}
    </Card>
  )
}

export const PlannedEventDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { logo, settings } = useSettings()
  const [toast, toastNode] = useToast()
  const [p, setP] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const load = useCallback(() => api.get(`/eventos-previos/${id}`, { noCache: true }).then(({ data }) => setP(data)).catch((e) => setError(errorMessage(e))), [id])
  useEffect(() => { load() }, [load])
  const status = async (s, msg) => { try { const { data } = await api.post(`/eventos-previos/${id}/estado`, { status: s }); setP(data); toast(msg) } catch (e) { toast(errorMessage(e), 'bad') } }
  const remove = async () => { try { await api.delete(`/eventos-previos/${id}`); navigate('/socorro/programacion') } catch (e) { toast(errorMessage(e), 'bad') } }
  const startPath = useMemo(() => (p ? (p.area === 'traslado' ? `/traslado-asistencial?programado=${p.id}` : `/socorro/${p.area === 'educacion' ? 'educacion' : 'eventos'}?programado=${p.id}`) : '#'), [p])
  if (error) return <div className="alert bad"><MdErrorOutline /><span>{error}</span></div>
  if (!p) return <div className="splash" style={{ minHeight: 300 }}><Spinner /></div>
  const open = ['borrador', 'cotizado', 'aprobado'].includes(p.status)
  return (
    <div className="cy-detail-page">
      <div className="cy-toolbar no-print" style={{ flexWrap: 'wrap', gap: 8 }}>
        <Link to="/socorro/programacion" className="btn btn-outline"><MdArrowBack /> Programación</Link>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {open && <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}><MdEdit /> Editar</button>}
          {p.status === 'borrador' && <button type="button" className="btn btn-outline" onClick={() => status('cotizado', 'Marcado como cotizado')}><MdSend /> Marcar cotizado</button>}
          {p.status === 'cotizado' && <button type="button" className="btn btn-outline" onClick={() => status('aprobado', 'Aprobado por el cliente')}><MdCheckCircle /> Cliente aprobó</button>}
          {open && <button type="button" className="btn btn-ghost" style={{ color: 'var(--bad)' }} onClick={() => status('cancelado', 'Cancelado')}><MdCancel /> Cancelar</button>}
          {p.status === 'cancelado' && <button type="button" className="btn btn-ghost" onClick={() => status('borrador', 'Reabierto como borrador')}><MdRestore /> Reabrir</button>}
          {['borrador', 'cancelado'].includes(p.status) && <button type="button" className="btn btn-ghost" style={{ color: 'var(--bad)' }} onClick={remove}><MdDelete /> Eliminar</button>}
          {['cotizado', 'aprobado'].includes(p.status) && <Link className="btn btn-primary" to={startPath}><MdPlayArrow /> {p.area === 'traslado' ? 'Iniciar traslado' : 'Iniciar evento'}</Link>}
          {p.event && <Link className="btn btn-outline" to={`/socorro/${p.event.area === 'educacion' ? 'educacion' : 'eventos'}/${p.event.id}`}>Ver evento {p.event.code}</Link>}
          {p.trip && <Link className="btn btn-outline" to={`/socorro/vehiculos/reportes/${p.trip.id}`}>Ver traslado {p.trip.code}</Link>}
          <button type="button" className="btn btn-primary" onClick={() => window.print()}><MdPrint /> Cotización PDF</button>
        </div>
      </div>
      <article className="cy-sheet ev-sheet">
        <header className="cy-sheet-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <img src={logo} alt={settings.ipsName} style={{ maxHeight: 56 }} />
          <div style={{ textAlign: 'right' }}><h2 style={{ margin: 0 }}>Cotización {p.code}</h2><small>{p.areaLabel} · <span className={`badge ${TONE[p.status]}`}>{p.statusLabel}</span></small></div>
        </header>
        <section className="cy-section">
          <h3 className="cy-section-title">Cliente</h3>
          <div className="cy-grid">
            {[['Empresa o persona', p.client.name], ['NIT / documento', p.client.nit], ['Contacto', p.client.contact], ['Teléfono', p.client.phone], ['Correo', p.client.email]].map(([l, v]) => <div key={l} className="cy-field"><span className="cy-field-label">{l}</span><span className="cy-field-value">{v || '—'}</span></div>)}
          </div>
        </section>
        <section className="cy-section">
          <h3 className="cy-section-title">Actividad</h3>
          <div className="cy-grid">
            {[['Actividad', p.name], ['Lugar', p.place], ['Inicio', fmtDateTime(p.startsAt)], ['Terminación', p.endsAt ? fmtDateTime(p.endsAt) : '—'], ['Personas que se atienden', p.attendees ?? '—'], ['Coordinador', p.coordinator?.fullName], ['Requiere conductor', p.needsDriver ? 'Sí' : 'No']].map(([l, v]) => <div key={l} className="cy-field"><span className="cy-field-label">{l}</span><span className="cy-field-value">{v || '—'}</span></div>)}
          </div>
          {p.description && <p style={{ margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>{p.description}</p>}
        </section>
        {(p.personnel.length > 0 || p.vehicles.length > 0 || p.elements.length > 0) && (
          <section className="cy-section ev-table-section">
            <h3 className="cy-section-title">Recursos</h3>
            <table className="ev-table"><thead><tr><th>Recurso</th><th>Detalle</th><th>Cantidad</th></tr></thead>
              <tbody>
                {/* IIPS-040 · Al cliente se le muestra el personal agrupado por cargo (sin Socorrismo, Juventud…); en pantalla, el desglose interno. */}
                {clientPersonnel(p.personnel).map((x, i) => <tr key={`c${i}`} className="print-only-row"><td>{x.role}</td><td>Personal</td><td>{x.quantity}</td></tr>)}
                {p.personnel.map((x, i) => <tr key={`p${i}`} className="no-print"><td>{x.role}</td><td>{x.agrupacion || 'Personal'}</td><td>{x.quantity}</td></tr>)}
                {p.vehicles.map((x, i) => <tr key={`v${i}`}><td>{x.type === 'otro' ? 'Vehículo' : `Ambulancia ${x.type}`}</td><td>{x.notes || '—'}</td><td>{x.quantity}</td></tr>)}
                {p.elements.map((x, i) => <tr key={`e${i}`}><td>{x.name}</td><td>Elemento</td><td>{x.quantity}</td></tr>)}
              </tbody>
            </table>
          </section>
        )}
        <section className="cy-section ev-table-section">
          <h3 className="cy-section-title">Valores</h3>
          {p.priceItems.length === 0 ? <p style={{ margin: 0, color: 'var(--muted)' }}>Sin valores registrados.</p> : (
            <table className="ev-table"><thead><tr><th>Concepto</th><th>Cantidad</th><th>Valor unitario</th><th>Total</th></tr></thead>
              <tbody>{p.priceItems.map((x, i) => <tr key={i}><td>{x.concept}</td><td>{x.quantity} {unitLabel(x.unit, x.quantity)}</td><td>{money(x.unitPrice)}</td><td>{money(x.total)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={3} style={{ textAlign: 'right', fontWeight: 700 }}>Total</td><td style={{ fontWeight: 700 }}>{money(p.total)}</td></tr></tfoot>
            </table>
          )}
          {p.validUntil && <p style={{ margin: '8px 0 0' }}>Cotización válida hasta el {p.validUntil.split('-').reverse().join('/')}.</p>}
          {p.notes && <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{p.notes}</p>}
        </section>
        <footer className="cy-sheet-footer"><span>{settings.ipsName}</span><span>Elaboró: {p.createdBy || '—'} · {fmtDateTime(p.createdAt)}</span></footer>
      </article>
      <div style={{ maxWidth: 900, margin: '16px auto 0' }}><EventInvoice p={p} onChange={setP} /></div>
      {editing && <PlannedForm initial={p} onClose={() => setEditing(false)} onSaved={(d) => { setEditing(false); setP(d); toast('Cambios guardados') }} />}
      {toastNode}
    </div>
  )
}
