import { useEffect, useState } from 'react';
import shapes from '@/lib/colombia.json';
type LocationRow = { ENTIDAD: string; CIUDAD: string; DEPARTAMENTO: string };
import { csvRows, sheetConfig } from '@/lib/google-sheets';
import type { Row } from '@/lib/model';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const aliases: Record<string, string> = {
  coinpe: 'cooinpe',
  coopsanluis: 'coosanluis',
  fonencap: 'fonemcap',
};
const fmt = (v: number) => v.toLocaleString('es-CO');
export default function Colombia({
  rows,
  consumed,
  source,
}: {
  rows: Row[];
  consumed: number;
  source: unknown;
}) {
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [status, setStatus] = useState('Actualizando ciudades…');
  const [focus, setFocus] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch(sheetConfig.csvUrl.replace('gid=209671180', 'gid=1266796668'), {
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const [head, ...records] = csvRows(await r.text());
        const e = head.map(norm).indexOf('entidad'),
          c = head.map(norm).indexOf('ciudad');
        const d = head.map(norm).indexOf('departamento');
        if (e < 0 || c < 0 || d < 0) throw Error();
        setLocations(
          records.map((r) => ({
            DEPARTAMENTO: r[d] || '',
            ENTIDAD: r[e] || '',
            CIUDAD: r[c] || '',
          })),
        );
        setStatus('');
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStatus(
            'No se pudo actualizar Entidad Ciudad. Vuelve a abrir la pestaña para reintentar.',
          );
      });
    return () => controller.abort();
  }, [source]);
  if (status && !locations.length)
    return (
      <section className="panel" role="status">
        {status}
      </section>
    );
  const lookup = new Map<string, { city: string; zone?: string }>();
  for (const { ENTIDAD, CIUDAD, DEPARTAMENTO } of locations) {
    const id = norm(ENTIDAD.split(/\s+-\s+/)[0]);
    const key = aliases[id] ?? id;
    const dep = norm(DEPARTAMENTO);
    const zone = shapes.find(
      (a) => norm(a.name) === (dep === 'bogota' ? 'bogotadc' : dep),
    )?.name;
    const prev = lookup.get(key);
    lookup.set(
      key,
      prev && prev.zone !== zone
        ? { city: 'Revisar departamentos' }
        : { city: CIUDAD.trim(), zone },
    );
  }
  const entries = rows
    .map((r) => {
      const { city, zone } = lookup.get(norm(r.entity)) ?? { city: '' };
      return { entity: r.entity, city, zone, n: r.debtor + r.codebtor };
    })
    .filter((r) => r.n > 0);
  const sum = (list: typeof entries) => list.reduce((s, r) => s + r.n, 0);
  const total = sum(entries),
    missing = entries.filter((r) => !r.zone);
  const areas = shapes
    .map((s) => ({ ...s, n: sum(entries.filter((r) => r.zone === s.name)) }))
    .sort((a, b) => b.n - a.n);
  const max = areas[0].n;
  const color = (v: number) =>
    v ? 'hsl(170 68% ' + (86 - 64 * Math.sqrt(v / max)) + '%)' : '#e3eaee';
  const current = areas.find((a) => a.name === focus) ?? areas[0];
  return (
    <section className="panel">
      <h3>Mapa de colocación · Bolsa vigente</h3>
      <p>Marzo 2026 – febrero 2027 · Deudor + codeudor</p>
      <div className="geo-summary">
        <div>
          Consumo de la bolsa<b>{fmt(consumed)} de 15.000</b>
        </div>
        <div>
          Consumos seleccionados<b>{fmt(total)}</b>
        </div>
        <div>
          Con departamento<b>{fmt(total - sum(missing))}</b>
        </div>
        <div>
          Sin ubicar<b>{fmt(sum(missing))}</b>
        </div>
      </div>
      <p>
        Selecciona un departamento en el mapa o en la lista para ver sus
        entidades. Los tonos más oscuros indican mayor consumo. Los porcentajes
        corresponden a la selección.
      </p>
      {status && <p role="status">{status}</p>}
      <div className="geo-grid">
        <div>
          <svg
            viewBox="-10 35 1610 1820"
            style={{ width: '100%', height: 480 }}
            aria-label="Colombia por departamento"
          >
            {[...areas].reverse().map((a) => (
              <path
                key={a.name}
                d={a.path}
                fillRule="evenodd"
                fill={color(a.n)}
                stroke={current === a ? '#102d46' : 'white'}
                strokeWidth={current === a ? 6 : 3}
                onClick={() => setFocus(a.name)}
                onMouseEnter={() => setFocus(a.name)}
                style={{ cursor: 'pointer' }}
              >
                <title>{a.name + ' · ' + fmt(a.n)}</title>
              </path>
            ))}
          </svg>
          <div style={{ textAlign: 'center', fontSize: 13 }}>
            Gris · sin consumo ubicado{' '}
            {max > 0 && (
              <>
                　1{' '}
                <span
                  style={{
                    display: 'inline-block',
                    width: 100,
                    height: 10,
                    background: 'linear-gradient(90deg,#c3f4ec,#126055)',
                  }}
                />{' '}
                {fmt(max)}
              </>
            )}
          </div>
        </div>
        <div>
          <strong>
            {current.name} · {fmt(current.n)}
          </strong>
          <div style={{ minHeight: 65, margin: '8px 0 16px', fontSize: 13 }}>
            {entries
              .filter((r) => r.zone === current.name)
              .map((r) => (
                <div key={r.entity}>
                  {r.city.split(',')[0]} · {r.entity} · {fmt(r.n)}
                </div>
              ))}
            {!current.n && 'Sin consumos ubicados para esta selección.'}
          </div>
          {areas
            .filter((a) => a.n)
            .map((a) => (
              <button
                type="button"
                key={a.name}
                className="geo-row"
                aria-pressed={a === current}
                onClick={() => setFocus(a.name)}
              >
                <span
                  style={{
                    background: color(a.n),
                    width: 13,
                    height: 13,
                    borderRadius: 3,
                  }}
                />
                {a.name}
                <b style={{ marginLeft: 'auto' }}>{fmt(a.n)}</b>
                <small>{((100 * a.n) / total).toFixed(1)} %</small>
              </button>
            ))}
          {missing.length > 0 && (
            <details open style={{ marginTop: 16, fontSize: 13 }}>
              <summary>Sin ubicar · {fmt(sum(missing))}</summary>
              {missing.map((r) => (
                <div key={r.entity}>
                  {r.entity} · {r.city || 'Sin departamento'} · {fmt(r.n)}
                </div>
              ))}
              <p>Revisa la entidad y su departamento en Entidad Ciudad.</p>
            </details>
          )}
        </div>
      </div>
      <small>
        Datos de{' '}
        <a href={sheetConfig.editUrl.replace('209671180', '1266796668')}>
          Entidad Ciudad
        </a>{' '}
        · Límites adaptados de{' '}
        <a href="https://www.geoboundaries.org/">geoBoundaries</a>, Wambacher, ©{' '}
        <a href="https://www.openstreetmap.org/copyright">
          OpenStreetMap (ODbL)
        </a>
      </small>
    </section>
  );
}
