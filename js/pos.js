import { iniciarPagina, listarPeriodos, preencherPeriodos, avisar, mostrarErro, confirmar } from './pagina.js?v=202612011850';
import { tons } from './cores.js?v=202612011850';
import { sb, q, rpc } from './supabase.js?v=202612011850';
import { esc, DIAS, parseData, isoData, somaDias, segundaDaSemana, ddmm, ddmmaaaa, diaIso, duracao } from './util.js?v=202612011850';

const { main } = await iniciarPagina('pos');

main.innerHTML = `
  <header class="cabecalho">
    <div><h1>Planejamento da pós</h1>
    <p class="sub">Semana e Sábado são planejamentos separados. Cada módulo é salvo quando você confirma.</p></div>
  </header>
  <section class="card barra">
    <div class="campo" style="flex:0 1 150px"><label for="per">Período letivo</label><select id="per"></select></div>
    <div class="campo" style="flex:1 1 300px"><label for="turma">Turma de pós</label><select id="turma"></select></div>
    <div class="campo"><span class="rotulo">Modo</span>
      <div class="seg" role="group" aria-label="Modo da pós">
        <button type="button" class="sb" data-modo="semana">Semana</button>
        <button type="button" class="sb" data-modo="sabado">Sábado</button>
      </div></div>
    <div class="campo" style="flex:0 1 auto"><span class="rotulo">Calendário da pós</span><span id="pos-cal" class="pos-cal-txt"></span></div>
  </section>
  <div id="msg" class="oculto" role="alert"></div>
  <div id="area"></div>`;

const $m = (s) => main.querySelector(s);
const msg = $m('#msg');
const NOME_FMT = { '10_semanas': '10 semanas · 3h', '8_semanas': '8 semanas · 3h45', manha: 'Manhã', tarde: 'Tarde', integral: 'Dia inteiro',
  manha_9: 'Manhã · 9 aulas', tarde_9: 'Tarde · 9 aulas', integral_9: 'Dia inteiro · 9 aulas' };
// sábado: turno (manhã, tarde, dia inteiro) + nº de aulas (8 ou 9) definem o formato e o horário
const fmtSabado = (turno, n) => (n === 9 ? `${turno}_9` : turno);
const turnoDe = (f) => String(f || 'manha').replace('_9', '');
// turnos de cada formato (o dia inteiro usa manhã + tarde do mesmo tipo)
const TURNOS = (f) => (f === 'integral' ? ['manha', 'tarde'] : f === 'integral_9' ? ['manha_9', 'tarde_9'] : [f]);
const minutosFmt = (f) => TURNOS(f).reduce((n, t) => n + (HP[t]?.minutos || 0), 0);

const [periodos, cursos, matrizes, horariosPos, profs] = await Promise.all([
  listarPeriodos(),
  q(sb.from('cursos').select('*')),
  q(sb.from('matrizes').select('*')),
  q(sb.from('horarios_pos').select('*')),
  q(sb.from('professores').select('id, nome, apelido, cor, ativo').order('nome')),
]);
const HP = Object.fromEntries(horariosPos.map((h) => [h.formato, { inicio: h.inicio.slice(0, 5), fim: h.fim.slice(0, 5), minutos: h.minutos_aula }]));
const profNome = (id) => profs.find((p) => p.id === id)?.nome || '?';
const profCor = (id) => profs.find((p) => p.id === id)?.cor || '#8A8A93';

let periodoId = preencherPeriodos($m('#per'), periodos);
// calendário da pós (em branco no período = o mesmo da graduação)
const posIni = () => periodo.pos_inicio || periodo.inicio, posFim = () => periodo.pos_fim || periodo.fim;
let anteriores = new Map();
let periodo = null, turma = null, modo = sessionStorage.getItem('pos-modo') || 'semana';
let modulos = [], ofertas = [], encontros = [], feriados = [], ambientes = [];
let gradDias = [], disp = [], encontrosPeriodo = [];
let verTudo = false;

function marcarModo() { main.querySelectorAll('[data-modo]').forEach((b) => { b.classList.toggle('sb-on', b.dataset.modo === modo); b.setAttribute('aria-pressed', String(b.dataset.modo === modo)); }); }
main.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.modo; try { sessionStorage.setItem('pos-modo', modo); } catch { /* ignora */ } marcarModo(); desenhar(); }));
marcarModo();

async function carregarTurmas() {
  const sel = $m('#turma');
  if (!periodoId) { sel.innerHTML = '<option>—</option>'; sel.disabled = true; $m('#area').innerHTML = '<p class="muted">Crie um período em Configurações acadêmicas.</p>'; return; }
  periodo = periodos.find((p) => p.id === periodoId);
  $m('#pos-cal').innerHTML = `${ddmmaaaa(parseData(posIni()))} a ${ddmmaaaa(parseData(posFim()))}${periodo.pos_inicio ? '' : ' <span class="muted">(igual à graduação)</span>'}`;
  const ts = (await q(sb.from('turmas').select('*').eq('periodo_id', periodoId).eq('semestre', 0)))
    .map((t) => { const m = matrizes.find((x) => x.id === t.matriz_id); const c = cursos.find((x) => x.id === m.curso_id); return { ...t, rotulo: `${c.nome} · ${t.identificacao}`, curso: c }; })
    .filter((t) => t.curso.nivel === 'pos').sort((a, b) => a.rotulo.localeCompare(b.rotulo));
  if (!ts.length) {
    sel.innerHTML = '<option>Nenhuma turma de pós</option>'; sel.disabled = true;
    const ant = periodos.filter((p) => p.inicio < periodo.inicio).sort((a, b) => b.inicio.localeCompare(a.inicio))[0];
    $m('#area').innerHTML = `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:10px;align-items:flex-start">
      <p style="margin:0">Este período ainda não tem turma de pós.</p>
      ${ant ? `<button class="btn btn-p" type="button" id="continuar-pos">Trazer as turmas em andamento de ${ant.ano}/${ant.semestre}</button>
      <span class="muted" style="font-size:12.5px">Vêm só as turmas que ainda têm módulo por fazer; os módulos já dados aparecem como concluídos.</span>` : ''}
      <span class="muted" style="font-size:12.5px">Turma nova: crie em Gestão de turmas.</span></div>`;
    $m('#continuar-pos')?.addEventListener('click', async (ev) => {
      ev.target.disabled = true;
      try {
        const r = await rpc('continuar_turmas_pos', { p_origem: ant.id, p_destino: periodoId });
        avisar(r.criadas.length ? `Turmas trazidas: ${r.criadas.join(', ')}.` : 'Nenhuma turma em andamento no período anterior.', r.criadas.length ? 'ok' : 'aviso');
        carregarTurmas();
      } catch (e) { ev.target.disabled = false; avisar(e.message, 'erro'); }
    });
    return;
  }
  sel.disabled = false;
  sel.innerHTML = ts.map((t) => `<option value="${t.id}">${esc(t.rotulo)}</option>`).join('');
  const salva = sessionStorage.getItem('pos-turma');
  if (ts.some((t) => t.id === salva)) sel.value = salva;
  sel._turmas = ts;
  await carregarTurma(sel.value);
}

async function carregarTurma(id) {
  turma = $m('#turma')._turmas.find((t) => t.id === id);
  try { sessionStorage.setItem('pos-turma', id); } catch { /* ignora */ }
  $m('#area').innerHTML = '<p class="carregando">Carregando…</p>';
  const aulasPer = await q(sb.from('v_aulas_horario').select('id, dia_semana').eq('periodo_id', periodoId));
  const ids = aulasPer.map((a) => a.id);
  const [mods, ofs, fer, amb, ap, dsp, encPer, ant] = await Promise.all([
    q(sb.from('componentes').select('*').eq('matriz_id', turma.matriz_id).eq('ativo', true).in('modalidade', ['pos', 'tcc']).order('ordem')),
    q(sb.from('ofertas_pos').select('*').eq('turma_id', turma.id)),
    q(sb.from('dias_nao_letivos').select('data, motivo').eq('periodo_id', periodoId)),
    q(sb.from('ambientes').select('id, nome').order('nome')),
    ids.length ? q(sb.from('aula_professores').select('aula_id, professor_id').in('aula_id', ids)) : [],
    q(sb.from('disponibilidades').select('*').eq('periodo_id', periodoId)),
    q(sb.from('v_encontros').select('*').eq('periodo_id', periodoId)),
    rpc('pos_modulos_anteriores', { p_turma: turma.id }).catch(() => []),
  ]);
  anteriores = new Map((ant || []).map((a) => [a.componente_id, a]));
  modulos = mods; ofertas = ofs; feriados = fer; ambientes = amb; disp = dsp; encontrosPeriodo = encPer;
  encontros = encPer.filter((e) => e.turma_id === turma.id);
  gradDias = ap.map((x) => `${x.professor_id}|${aulasPer.find((a) => a.id === x.aula_id).dia_semana}`);
  desenhar();
}

// ---------- turmas juntas (mesmo professor, data, horário, módulo e sala em outra turma) ----------
const rotTurma = (id) => ($m('#turma')._turmas || []).find((t) => t.id === id)?.identificacao || 'outra turma';
function juntasDe(e) {
  return encontrosPeriodo.filter((x) => x.turma_id !== e.turma_id && x.professor_id === e.professor_id && x.data === e.data
    && x.inicio === e.inicio && x.fim === e.fim && x.componente === e.componente && (x.ambiente_id || null) === (e.ambiente_id || null))
    .map((x) => x.turma_id);
}
function turmasJuntasDaOferta(of) {
  const ids = new Set();
  encontros.filter((e) => e.oferta_id === of.id).forEach((e) => juntasDe(e).forEach((t) => ids.add(t)));
  return [...ids].map(rotTurma);
}

// ---------- contadores ----------
function minutosDe(compId, m) {
  const of = ofertas.find((o) => o.componente_id === compId && o.modo === m);
  return of ? encontros.filter((e) => e.oferta_id === of.id).reduce((t, e) => t + e.minutos, 0) : 0;
}

// ---------- calendário ----------
function semanasDoPeriodo() {
  const ini = segundaDaSemana(parseData(posIni())), fim = parseData(posFim());
  const out = []; for (let s = ini, n = 1; s <= fim; s = somaDias(s, 7), n++) out.push({ n, seg: s });
  return out;
}

function desenhar() {
  if (!turma) return;
  const semanas = semanasDoPeriodo();
  const mostrar = verTudo ? semanas : semanas.slice(0, 10);
  const ferMap = Object.fromEntries(feriados.map((f) => [f.data, f.motivo]));
  const doModo = encontros.filter((e) => e.modo === modo);
  const celula = (iso, filtro) => {
    const dt = parseData(iso);
    if (dt < parseData(posIni()) || dt > parseData(posFim())) return '<div class="pcel pcel-fora"></div>';
    if (ferMap[iso]) return `<div class="pcel pcel-fer"><b>Não letivo</b><span>${esc(ferMap[iso])}</span></div>`;
    const es = doModo.filter((e) => e.data === iso && filtro(e));
    if (!es.length) return '<div class="pcel"></div>';
    return es.map((e) => {
      const of = ofertas.find((o) => o.id === e.oferta_id);
      const tot = encontros.filter((x) => x.oferta_id === e.oferta_id).sort((a, b) => a.data.localeCompare(b.data) || a.inicio.localeCompare(b.inicio));
      const n = tot.findIndex((x) => x.id === e.id) + 1;
      const t = tons(profCor(of.professor_id));
      return `<button type="button" class="pcel pcel-aula" data-mod="${e.componente_id}" style="background:${t.fundo};border-color:${t.borda};color:${t.texto}" title="${esc(e.componente)} · ${esc(profNome(of.professor_id))}">
        <b>${esc(e.componente)}</b><span>${esc(profs.find((p) => p.id === of.professor_id)?.apelido || profNome(of.professor_id).split(' ')[0])} · ${e.inicio.slice(0, 5)}–${e.fim.slice(0, 5)} · ${n}/${tot.length}</span>${(() => { const j = juntasDe(e); return j.length ? `<span class="pjunto">junto com ${esc(j.map(rotTurma).join(', '))}</span>` : ''; })()}</button>`;
    }).join('');
  };
  const cab = modo === 'semana'
    ? `<div class="prow pcab"><span>Semana</span>${[1, 2, 3, 4, 5].map((d) => `<span>${DIAS[d]}</span>`).join('')}</div>`
    : `<div class="prow prow-sab pcab"><span>Semana</span><span>Manhã · ${HP.manha?.inicio}–${HP.manha?.fim}</span><span>Tarde · ${HP.tarde?.inicio}–${HP.tarde?.fim}</span></div>`;
  const linhas = mostrar.map((s) => {
    const rot = `<span class="pwk num"><b>Sem. ${s.n}</b>${ddmm(s.seg)}${modo === 'semana' ? ' a ' + ddmm(somaDias(s.seg, 4)) : ''}</span>`;
    if (modo === 'semana') return `<div class="prow">${rot}${[0, 1, 2, 3, 4].map((i) => `<div class="pdia">${celula(isoData(somaDias(s.seg, i)), () => true)}</div>`).join('')}</div>`;
    const sab = isoData(somaDias(s.seg, 5));
    return `<div class="prow prow-sab"><span class="pwk num"><b>Sem. ${s.n}</b>${ddmm(somaDias(s.seg, 5))}</span>
      <div class="pdia">${celula(sab, (e) => e.inicio < '12:30')}</div><div class="pdia">${celula(sab, (e) => e.inicio >= '12:30')}</div></div>`;
  }).join('');

  $m('#area').innerHTML = `
    <div class="duas-colunas" style="align-items:flex-start">
      <aside class="card painel" style="flex:1 1 260px;max-width:330px;gap:8px">
        <h2 style="font-size:15px">Módulos</h2>
        <span class="muted" style="font-size:12px">Clique para planejar ou editar no modo ${modo === 'semana' ? 'Semana' : 'Sábado'}.</span>
        ${modulos.map((c) => {
          const feito = anteriores.get(c.id);
          if (feito && !ofertas.some((o) => o.componente_id === c.id)) return `<div class="pmod pmod-feito"><b>${esc(c.nome)}</b><span class="pchip ok">Concluído em ${esc(feito.periodo)} · ${duracao(feito.minutos)}</span></div>`;
          if (c.modalidade === 'tcc') return `<div class="pmod" style="background:#FAFAFB"><b>${esc(c.nome)}</b><span class="muted" style="font-size:12px">Orientação lançada em Atividades complementares.</span></div>`;
          const sem = minutosDe(c.id, 'semana'), sab = minutosDe(c.id, 'sabado'), alvo = (c.carga ?? 30) * 60;
          const encDe = (m) => { const o = ofertas.find((x) => x.componente_id === c.id && x.modo === m); return o ? { n: encontros.filter((e) => e.oferta_id === o.id).length, prev: o.encontros_previstos } : null; };
          const of = ofertas.find((o) => o.componente_id === c.id && o.modo === modo);
          const chip = (m, v) => { const x = encDe(m); const ok = x?.prev ? x.n >= x.prev : v >= alvo;
            return `<span class="pchip${m === modo ? ' on' : ''}${ok ? ' ok' : ''}">${m === 'semana' ? 'Semana' : 'Sábado'} ${x?.prev ? `${x.n}/${x.prev} enc. · ${duracao(v)}` : `${duracao(v)}/${c.carga ?? 30}h`}</span>`; };
          return `<button type="button" class="pmod" data-mod="${c.id}"><b>${esc(c.nome)}</b>
            <span style="display:flex;gap:6px;flex-wrap:wrap">${chip('semana', sem)}${chip('sabado', sab)}</span>
            <span class="muted" style="font-size:12px">${of ? `${esc(profNome(of.professor_id))} · ${NOME_FMT[of.formato]}` : 'Não planejado neste modo'}</span>
            ${of && turmasJuntasDaOferta(of).length ? `<span class="pjunto">Junto com ${esc(turmasJuntasDaOferta(of).join(', '))}</span>` : ''}</button>`;
        }).join('') || '<p class="muted">Nenhum módulo na matriz.</p>'}
      </aside>
      <section class="card" style="flex:3 1 560px;min-width:0;padding:14px;overflow-x:auto">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;padding-bottom:10px">
          <h2 style="font-size:15px">${modo === 'semana' ? 'Semana' : 'Sábado'} · ${verTudo ? `semanas 1 a ${semanas.length}` : '1º período (semanas 1 a 10)'}</h2>
          <span class="muted" style="font-size:12.5px">${esc(turma.identificacao)} · ${(() => { const n = encontros.filter((e) => e.modo === modo).length; return n === 1 ? '1 encontro salvo' : n + ' encontros salvos'; })()} neste modo</span>
        </div>
        <div style="min-width:${modo === 'semana' ? 640 : 420}px">${cab}${linhas}</div>
        ${semanas.length > 10 ? `<button class="btn" type="button" id="ver-tudo" style="margin-top:10px">${verTudo ? 'Mostrar só o 1º período' : `Mostrar 2º período (semanas 11 a ${semanas.length})`}</button>` : ''}
      </section>
    </div>`;
  $m('#ver-tudo')?.addEventListener('click', () => { verTudo = !verTudo; desenhar(); });
  main.querySelectorAll('[data-mod]').forEach((b) => b.addEventListener('click', () => abrirModulo(b.dataset.mod)));
}

// ---------- geração de datas ----------
// gera encontros a partir da 1ª data, nos dias escolhidos, pulando dias não letivos, até a quantidade pedida
function gerarDatas({ primeira, formato, qtd, dias }) {
  const fer = new Set(feriados.map((f) => f.data));
  const fim = parseData(posFim());
  const out = [];
  const pulados = [];
  for (let d = parseData(primeira); d <= fim && out.length < qtd; d = somaDias(d, 1)) {
    if (!dias.includes(diaIso(d))) continue;
    const iso = isoData(d);
    if (fer.has(iso)) { pulados.push(iso); continue; }
    const turnos = TURNOS(formato);
    for (const t of turnos) {
      if (out.length >= qtd) break;
      const h = HP[t];
      out.push({ data: iso, inicio: h.inicio, fim: h.fim, minutos: h.minutos });
    }
  }
  return { encontros: out, total: out.reduce((n, e) => n + e.minutos, 0), pulados };
}
// nº de encontros sugerido pelo formato (para fechar a carga do módulo)
function qtdPadrao(formato, alvoMin) {
  if (String(formato).endsWith('_9')) return 9; // sábado 9 aulas: 9 encontros de 3h20
  if (['manha', 'tarde', 'integral'].includes(formato)) return 8; // sábado 8 aulas: 8 encontros de 3h45
  return Math.ceil(alvoMin / minutosFmt(formato)) * TURNOS(formato).length;
}

// ---------- janela do módulo ----------
function abrirModulo(compId) {
  const c = modulos.find((x) => x.id === compId);
  const of = ofertas.find((o) => o.componente_id === compId && o.modo === modo);
  const alvoMin = (c.carga ?? 30) * 60;
  let lista = of ? encontros.filter((e) => e.oferta_id === of.id).map((e) => ({ data: e.data, inicio: e.inicio.slice(0, 5), fim: e.fim.slice(0, 5), minutos: e.minutos, ambiente: '' })).sort((a, b) => a.data.localeCompare(b.data) || a.inicio.localeCompare(b.inicio)) : [];
  const ambSalvo = of ? (encontros.find((e) => e.oferta_id === of.id && e.ambiente_id)?.ambiente_id) : null;
  let pulados = [];
  const formatos = modo === 'semana' ? ['10_semanas', '8_semanas'] : ['manha', 'tarde', 'integral'];
  const estado = {
    professor: of?.professor_id || '', formato: of?.formato || formatos[0],
    dias: of && lista.length ? [...new Set(lista.map((e) => diaIso(parseData(e.data))))].sort() : [modo === 'semana' ? 1 : 6],
    primeira: lista[0]?.data || '', ambiente: '',
  };
  estado.qtd = of?.encontros_previstos || (of && lista.length ? lista.length : qtdPadrao(estado.formato, alvoMin));

  const dlg = document.createElement('dialog');
  dlg.className = 'dialogo';
  dlg.style.width = 'min(640px, calc(100vw - 32px))';
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());

  // nome do ambiente salvo
  if (ambSalvo) sb.from('ambientes').select('nome').eq('id', ambSalvo).single().then(({ data }) => { if (data && !estado.ambiente) { estado.ambiente = data.nome; render(); } });

  // módulos com o mesmo nome já planejados em outras turmas, no mesmo modo
  const fontes = [...new Map(encontrosPeriodo.filter((e) => e.turma_id !== turma.id && e.componente === c.nome && e.modo === modo)
    .map((e) => [e.oferta_id, { oferta: e.oferta_id, turma: e.turma_id, prof: e.professor_id, n: encontrosPeriodo.filter((x) => x.oferta_id === e.oferta_id).length }])).values()];

  function avisosProfessor() {
    const r = [];
    if (!estado.professor) return r;
    const nome = profNome(estado.professor).split(' ')[0];
    const dias = [...new Set(lista.map((e) => diaIso(parseData(e.data))))];
    for (const d of dias) {
      if (gradDias.includes(`${estado.professor}|${d}`)) r.push({ ok: false, t: `${nome} tem aula de graduação na ${DIAS[d].toLowerCase()}. A pós bloqueia o dia inteiro.` });
      const dp = disp.find((x) => x.professor_id === estado.professor && x.dia_semana === d);
      const ini = lista.find((e) => diaIso(parseData(e.data)) === d);
      if (!dp) r.push({ ok: false, t: `${nome} não marcou disponibilidade na ${DIAS[d].toLowerCase()}.` });
      else if (ini && (dp.inicio.slice(0, 5) > ini.inicio || dp.fim.slice(0, 5) < ini.fim)) r.push({ ok: false, t: `${nome} está disponível na ${DIAS[d].toLowerCase()} das ${dp.inicio.slice(0, 5)} às ${dp.fim.slice(0, 5)}.` });
    }
    const outros = encontrosPeriodo.filter((e) => e.professor_id === estado.professor && !(e.turma_id === turma.id && e.componente_id === c.id && e.modo === modo));
    const ambId = ambientes.find((a) => a.nome.toLowerCase() === (estado.ambiente || '').trim().toLowerCase())?.id || null;
    // mesma aula em outra turma (mesmo módulo, horário e sala) = turmas juntas, não é choque
    const junto = (e, x) => e.turma_id !== turma.id && e.componente === c.nome && e.inicio.slice(0, 5) === x.inicio && e.fim.slice(0, 5) === x.fim && (e.ambiente_id || null) === ambId;
    const choque = lista.find((x) => outros.some((e) => e.data === x.data && e.inicio.slice(0, 5) < x.fim && x.inicio < e.fim.slice(0, 5) && !junto(e, x)));
    if (choque) r.push({ ok: false, t: `${nome} já tem outro encontro de pós em ${ddmmaaaa(parseData(choque.data))}. Se for a mesma aula de outra turma, use o mesmo horário e a mesma sala.` });
    const juntas = [...new Set(lista.flatMap((x) => outros.filter((e) => e.data === x.data && junto(e, x)).map((e) => e.turma_id)))];
    if (juntas.length) r.push({ ok: true, t: `Aula junto com ${juntas.map(rotTurma).join(', ')}: a carga de ${nome} conta uma vez só.` });
    if (!r.some((x) => !x.ok) && !r.length && lista.length) r.push({ ok: true, t: `${nome}: sem graduação nesses dias, disponível e sem outro encontro` });
    return r;
  }

  function render() {
    const total = lista.reduce((t, e) => t + e.minutos, 0);
    const checks = [
      ...(lista.length ? [{ ok: lista.length <= estado.qtd, t: `${lista.length} de ${estado.qtd} encontros · ${duracao(total)} (matriz: ${c.carga ?? 30}h)${lista.length < estado.qtd ? ' (incompleto)' : lista.length > estado.qtd ? ' — passou do número de encontros' : ''}` }] : []),
      ...avisosProfessor(),
    ];
    const podeSalvar = lista.length && estado.professor && checks.every((x) => x.ok || x.t.includes('incompleto'));
    dlg.innerHTML = `<form method="dialog" class="dialogo-form">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><h2>${esc(c.nome)}</h2><p class="muted" style="margin:4px 0 0;font-size:13px">${esc(turma.rotulo)} · modo ${modo === 'semana' ? 'Semana' : 'Sábado'}</p></div><button class="btn btn-s" type="button" data-fechar>Fechar</button></div>
      ${fontes.length ? `<div class="pcopiar"><div class="campo" style="flex:1 1 260px"><label for="m-fonte">Mesma aula de outra turma (turmas juntas)</label>
        <select id="m-fonte"><option value="">Escolha a turma…</option>${fontes.map((f) => `<option value="${f.oferta}">${esc(rotTurma(f.turma))} · ${esc(profNome(f.prof).split(' ')[0])} · ${f.n} encontros</option>`).join('')}</select></div>
        <button class="btn btn-s" type="button" id="m-copiar">Copiar professor, datas e sala</button></div>` : ''}
      <div class="linha-form" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <div class="campo"><label for="m-prof">Professor</label><select id="m-prof"><option value="">Escolha…</option>${profs.filter((p) => p.ativo || p.id === estado.professor).map((p) => `<option value="${p.id}"${p.id === estado.professor ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label for="m-amb">Ambiente</label><input id="m-amb" list="m-lamb" value="${esc(estado.ambiente)}" placeholder="Ex.: Sala 21" autocomplete="off"><datalist id="m-lamb">${ambientes.map((a) => `<option value="${esc(a.nome)}">`).join('')}</datalist></div>
      </div>
      <fieldset style="border:0;padding:0;margin:0"><legend class="rotulo" style="padding:0;margin-bottom:8px">Formato</legend>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${formatos.map((f0) => {
          const f = modo === 'sabado' ? fmtSabado(f0, estado.qtd) : f0;
          const ts = TURNOS(f).map((t) => HP[t]);
          if (ts.some((x) => !x)) return '';
          const faixa = ts.map((x) => `${x.inicio}–${x.fim}`).join(' e ');
          return `<label class="opt${estado.formato === f ? ' opt-on' : ''}"><input type="radio" name="fmt" value="${f}" ${estado.formato === f ? 'checked' : ''}><span><b>${NOME_FMT[f0]}</b><br><span class="muted num">${faixa} · ${duracao(minutosFmt(f))} por ${ts.length > 1 ? 'sábado' : 'encontro'}</span></span></label>`;
        }).join('')}</div></fieldset>
      ${modo === 'semana' ? `<div class="campo"><span class="rotulo">Dias da semana <span class="muted" style="font-weight:400">(marque dois para o módulo andar duas vezes por semana)</span></span>
        <div class="pdias">${[1, 2, 3, 4, 5].map((d) => `<label class="check"><input type="checkbox" data-dia="${d}"${estado.dias.includes(d) ? ' checked' : ''}> ${DIAS[d]}</label>`).join('')}</div></div>` : ''}
      <div class="linha-form" style="grid-template-columns:auto 1fr auto;align-items:end">
        <div class="campo"><label for="m-qtd">${modo === 'sabado' ? 'Nº de aulas' : 'Nº de encontros'}</label><select id="m-qtd">${[...new Set([...(modo === 'sabado' ? [8, 9] : [8, 9, 10]), estado.qtd])].sort((a, b) => a - b).map((n) => `<option value="${n}"${n === estado.qtd ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="campo"><label for="m-pri">1º encontro</label><input id="m-pri" type="date" value="${estado.primeira}" min="${posIni()}" max="${posFim()}"></div>
        <button class="btn" type="button" id="m-gerar">${lista.length ? 'Gerar de novo' : 'Gerar datas'}</button>
      </div>
      ${lista.length ? `<div style="border:1px solid var(--borda);border-radius:10px;max-height:220px;overflow:auto">
        ${lista.map((e, i) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 10px;border-bottom:1px solid var(--linha);font-size:13px">
          <span class="num">${i + 1}. ${DIAS[diaIso(parseData(e.data))].slice(0, 3)} ${ddmmaaaa(parseData(e.data))} · ${e.inicio}–${e.fim} · ${duracao(e.minutos)}</span>
          <button type="button" class="btn btn-s" data-rm="${i}" aria-label="Remover encontro ${i + 1}">Remover</button></div>`).join('')}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn btn-s" type="button" id="m-completar" ${lista.length >= estado.qtd ? 'disabled' : ''}>Completar com as próximas datas</button>

        ${pulados.length ? `<span class="muted" style="font-size:12.5px;align-self:center">Pulou dia não letivo: ${pulados.map((p) => ddmm(parseData(p))).join(', ')}</span>` : ''}</div>` : '<p class="muted" style="margin:0;font-size:13px">Escolha o formato e o 1º encontro e clique em Gerar datas. Os dias não letivos são pulados.</p>'}
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="muted" style="font-size:12.5px">Encontro avulso:</span>
        <input type="date" id="m-data-avulsa" min="${posIni()}" max="${posFim()}" aria-label="Data do encontro avulso" style="height:32px"><button class="btn btn-s" type="button" id="m-add">Adicionar encontro</button></div>
      ${checks.length ? `<div class="requisitos" style="gap:6px">${checks.map((x) => `<div class="req${x.ok ? ' ok' : x.t.includes('incompleto') ? '' : ' falha'}">${esc(x.t)}</div>`).join('')}</div>` : ''}
      <div class="oculto" data-msg role="alert"></div>
      <div class="dialogo-acoes" style="justify-content:space-between">
        <span>${of ? '<button class="btn" type="button" id="m-remover">Remover planejamento</button>' : ''}</span>
        <button class="btn btn-p" type="button" id="m-salvar" ${podeSalvar ? '' : 'disabled'}>Salvar módulo</button>
      </div></form>`;

    const v = (s) => dlg.querySelector(s);
    v('[data-fechar]').addEventListener('click', () => dlg.close());
    v('#m-copiar')?.addEventListener('click', async () => {
      const id = v('#m-fonte').value; if (!id) return;
      const es = encontrosPeriodo.filter((e) => e.oferta_id === id).sort((a, b) => a.data.localeCompare(b.data) || a.inicio.localeCompare(b.inicio));
      try {
        const [o] = await q(sb.from('ofertas_pos').select('formato, professor_id, encontros_previstos').eq('id', id));
        estado.professor = o.professor_id; estado.formato = o.formato; estado.qtd = o.encontros_previstos || es.length;
      } catch { estado.professor = es[0]?.professor_id || estado.professor; }
      lista = es.map((e) => ({ data: e.data, inicio: e.inicio.slice(0, 5), fim: e.fim.slice(0, 5), minutos: e.minutos, ambiente: '' }));
      estado.ambiente = ambientes.find((a) => a.id === es.find((e) => e.ambiente_id)?.ambiente_id)?.nome || '';
      estado.primeira = lista[0]?.data || ''; if (lista.length) estado.dias = [...new Set(lista.map((e) => diaIso(parseData(e.data))))].sort();
      pulados = [];
      render();
      avisar(`Copiado de ${rotTurma(es[0]?.turma_id)}. Confira e clique em Salvar módulo.`, 'aviso');
    });
    v('#m-prof').addEventListener('change', (e) => { estado.professor = e.target.value; render(); });
    v('#m-amb').addEventListener('change', (e) => { estado.ambiente = e.target.value.trim(); });
    dlg.querySelectorAll('input[name=fmt]').forEach((r) => r.addEventListener('change', () => { estado.formato = r.value; lista = []; estado.qtd = qtdPadrao(r.value, alvoMin); render(); }));
    dlg.querySelectorAll('[data-dia]').forEach((cb) => cb.addEventListener('change', () => {
      estado.dias = [...dlg.querySelectorAll('[data-dia]:checked')].map((x) => +x.dataset.dia); estado.primeira = ''; render();
    }));
    v('#m-qtd').addEventListener('change', (e) => {
      estado.qtd = +e.target.value;
      if (modo === 'sabado') { const novo = fmtSabado(turnoDe(estado.formato), estado.qtd); if (novo !== estado.formato) { estado.formato = novo; lista = []; } }
      render();
    });
    v('#m-add').addEventListener('click', () => {
      const iso = v('#m-data-avulsa').value; if (!iso) return;
      if (feriados.some((f) => f.data === iso)) { mostrarErro(v('[data-msg]'), new Error('Essa data é dia não letivo.')); return; }
      const t = TURNOS(estado.formato);
      for (const f of t) if (!lista.some((e) => e.data === iso && e.inicio === HP[f].inicio)) lista.push({ data: iso, inicio: HP[f].inicio, fim: HP[f].fim, minutos: HP[f].minutos, ambiente: '' });
      lista.sort((a, b) => a.data.localeCompare(b.data) || a.inicio.localeCompare(b.inicio));
      if (lista.length > estado.qtd) estado.qtd = lista.length; // encontro avulso a mais: aumenta o previsto
      render();
    });
    v('#m-pri').addEventListener('change', (e) => { estado.primeira = e.target.value; });
    v('#m-gerar').addEventListener('click', () => {
      const box = v('[data-msg]');
      let pri = estado.primeira;
      const dias = modo === 'semana' ? estado.dias : [6];
      if (!dias.length) { mostrarErro(box, new Error('Marque pelo menos um dia da semana.')); return; }
      if (!pri) {
        // primeira data do período num dos dias escolhidos
        let d = parseData(posIni()); while (!dias.includes(diaIso(d))) d = somaDias(d, 1); pri = isoData(d);
      }
      if (!dias.includes(diaIso(parseData(pri)))) { mostrarErro(box, new Error(`O 1º encontro precisa cair ${modo === 'semana' ? 'num dos dias marcados (' + dias.map((d) => DIAS[d].toLowerCase()).join(', ') + ')' : 'num sábado'}.`)); return; }
      estado.primeira = pri;
      const r = gerarDatas({ primeira: pri, formato: estado.formato, qtd: estado.qtd, dias });
      lista = r.encontros; pulados = r.pulados;
      render();
      if (lista.length < estado.qtd) mostrarErro(v('[data-msg]'), new Error(`O período da pós termina antes dos ${estado.qtd} encontros. Escolha uma data inicial mais cedo.`));
    });
    dlg.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { lista.splice(+b.dataset.rm, 1); render(); }));
    v('#m-completar')?.addEventListener('click', () => {
      const ult = lista[lista.length - 1];
      const prox = isoData(somaDias(parseData(ult.data), 1));
      const r = gerarDatas({ primeira: prox, formato: estado.formato, qtd: estado.qtd - lista.length, dias: modo === 'semana' ? estado.dias : [6] });
      lista = [...lista, ...r.encontros]; pulados = [...pulados, ...r.pulados];
      render();
    });
    v('#m-remover')?.addEventListener('click', async () => {
      if (!(await confirmar('Remover planejamento?', `Todos os encontros de ${c.nome} no modo ${modo === 'semana' ? 'Semana' : 'Sábado'} serão apagados.`, 'Remover', true))) return;
      try {
        await rpc('salvar_oferta_pos', { p_turma: turma.id, p_componente: c.id, p_modo: modo, p_professor: of.professor_id, p_formato: of.formato, p_encontros: [] });
        avisar('Planejamento removido.'); dlg.close(); carregarTurma(turma.id);
      } catch (e) { mostrarErro(v('[data-msg]'), e); }
    });
    v('#m-salvar').addEventListener('click', async () => {
      const botao = v('#m-salvar');
      botao.disabled = true; botao.textContent = 'Salvando…';
      try {
        await rpc('salvar_oferta_pos', {
          p_turma: turma.id, p_componente: c.id, p_modo: modo, p_professor: estado.professor, p_formato: estado.formato,
          p_encontros: lista.map((e) => ({ ...e, ambiente: (v('#m-amb').value || '').trim() || null })),
          p_previstos: estado.qtd,
        });
        avisar(`${c.nome}: ${lista.length} encontros salvos.`); dlg.close(); carregarTurma(turma.id);
      } catch (e) {
        mostrarErro(v('[data-msg]'), e);
        botao.disabled = false; botao.textContent = 'Salvar módulo';
      }
    });
  }
  render();
  dlg.showModal();
}

$m('#per').addEventListener('change', (e) => { periodoId = e.target.value; verTudo = false; carregarTurmas(); });
$m('#turma').addEventListener('change', (e) => carregarTurma(e.target.value));
await carregarTurmas();
