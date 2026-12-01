import { iniciarPagina, listarPeriodos, periodoRotulo, preencherPeriodos, avisar, abrirDialogo, confirmar, mostrarErro } from './pagina.js?v=202612011813';
import { sb, q, rpc } from './supabase.js?v=202612011813';
import { esc, parseData, ddmmaaaa, DIAS, diaIso, mostrarAlerta } from './util.js?v=202612011813';
import { enviarCalendario, abrirCalendario, removerCalendario } from './calendario.js?v=202612011813';
import { carregarAnalise } from './analise.js?v=202612011813';
import { carregarDiasLetivos, contarPorDia, abrirDiasLetivos } from './dias-letivos.js?v=202612011813';

const { main } = await iniciarPagina('configuracoes');

main.innerHTML = `
  <header class="cabecalho"><div>
    <h1>Configurações acadêmicas</h1>
    <p class="sub">Períodos, feriados, horários e ambientes. Tudo pela tela, sem SQL.</p>
  </div></header>
  <div class="abas" role="tablist" aria-label="Seções">
    <button class="aba" role="tab" data-aba="periodos">Períodos letivos</button>
    <button class="aba" role="tab" data-aba="feriados">Dias não letivos</button>
    <button class="aba" role="tab" data-aba="horarios">Horários</button>
    <button class="aba" role="tab" data-aba="ambientes">Ambientes</button>
  </div>
  <div id="area"></div>`;

const area = main.querySelector('#area');
const abas = { periodos: abaPeriodos, feriados: abaFeriados, horarios: abaHorarios, ambientes: abaAmbientes };
let abaAtual = (() => { try { return sessionStorage.getItem('config-aba') || 'periodos'; } catch { return 'periodos'; } })();

main.querySelectorAll('[data-aba]').forEach((b) => b.addEventListener('click', () => abrir(b.dataset.aba)));
abrir(abaAtual);

function abrir(nome) {
  abaAtual = nome;
  try { sessionStorage.setItem('config-aba', nome); } catch { /* ignora */ }
  main.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === nome)));
  area.innerHTML = '<p class="carregando">Carregando…</p>';
  abas[nome]().catch((e) => { area.innerHTML = '<div></div>'; mostrarErro(area.firstChild, e); });
}

// ================= Períodos =================
async function abaPeriodos() {
  const periodos = await listarPeriodos();
  const hoje = new Date().toISOString().slice(0, 10);
  area.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:20px">
      <section class="card tabela-box">
        <table>
          <thead><tr><th>Período</th><th>Início</th><th>Fim</th><th>Pós-graduação</th><th>Semanas letivas</th><th>Situação</th><th>Visível para professores</th><th>Calendário escolar</th><th></th></tr></thead>
          <tbody>${periodos.length ? periodos.map((p) => {
            const sem = p.semanas_letivas;
            const sit = hoje < p.inicio ? '<span class="chip chip-aviso">Futuro</span>' : hoje > p.fim ? '<span class="chip chip-neu">Encerrado</span>' : '<span class="chip chip-ok">Em andamento</span>';
            return `<tr><td><strong>${periodoRotulo(p)}</strong></td><td class="num">${ddmmaaaa(parseData(p.inicio))}</td><td class="num">${ddmmaaaa(parseData(p.fim))}</td>
              <td class="num">${p.pos_inicio ? `${ddmmaaaa(parseData(p.pos_inicio))} a ${ddmmaaaa(parseData(p.pos_fim))}` : '<span class="muted">igual à graduação</span>'}</td>
              <td class="num">${sem}</td><td>${sit}</td>
              <td><label class="check"><input type="checkbox" data-visivel="${p.id}"${p.visivel_professor ? ' checked' : ''}> ${p.visivel_professor ? 'Sim' : 'Não'}</label></td>
              <td><div class="acoes">${p.calendario_em
                ? `<button class="btn btn-s" data-cal-ver="${p.id}">Ver</button><button class="btn btn-s" data-cal-enviar="${p.id}">Trocar</button><button class="btn btn-s" data-cal-remover="${p.id}">Remover</button>`
                : `<button class="btn btn-s" data-cal-enviar="${p.id}">Enviar PDF</button>`}</div></td>
              <td><div class="acoes"><button class="btn btn-s" data-editar="${p.id}">Editar</button></div></td></tr>`;
          }).join('') : '<tr><td colspan="9" class="muted">Nenhum período cadastrado. Crie o primeiro ao lado.</td></tr>'}</tbody>
        </table>
        <input type="file" id="cal-arquivo" accept="application/pdf,.pdf" hidden>
        <p class="muted" style="margin:0;padding:10px 16px 14px;font-size:12.5px">O professor só vê os períodos marcados como visíveis (o seu atual e, se quiser, o anterior). Período novo começa oculto: deixe assim enquanto o horário estiver em montagem. O calendário em PDF (até 10 MB) fica guardado de forma privada e só quem tem login baixa.</p>
      </section>
      <form class="card painel" id="novo" style="max-width:640px">
        <h2>Novo período</h2>
        <div class="linha-form" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <div class="campo"><label for="ano">Ano</label><input id="ano" type="number" min="2020" max="2100" required value="${new Date().getFullYear() + 1}"></div>
          <div class="campo"><label for="sem">Semestre</label><select id="sem"><option>1</option><option>2</option></select></div>
          <div class="campo"><label for="ini">Início</label><input id="ini" type="date" required></div>
          <div class="campo"><label for="fim">Fim</label><input id="fim" type="date" required></div>
          <div class="campo"><label for="semletivas">Semanas letivas</label><input id="semletivas" type="number" min="1" max="30" value="20" required></div>
        </div>
        <fieldset class="pos-cal"><legend>Calendário da pós-graduação <span class="muted">(só se for diferente da graduação)</span></legend>
          <div class="linha-form" style="grid-template-columns:repeat(2,minmax(0,1fr))">
            <div class="campo"><label for="posini">Início da pós</label><input id="posini" type="date"></div>
            <div class="campo"><label for="posfim">Fim da pós</label><input id="posfim" type="date"></div></div></fieldset>
        <span class="muted" style="font-size:12.5px">Semanas letivas: usadas no contador de aulas da graduação (aulas por semana × semanas). Não aceita período repetido nem início depois do fim. A disponibilidade dos professores começa vazia em cada período (ou use Turmas > Copiar de outro período). O período novo começa oculto para os professores.</span>
        <div id="msg" class="oculto" role="alert"></div>
        <button class="btn btn-p" type="submit">Criar período</button>
      </form>
    </div>`;

  const form = area.querySelector('#novo');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      if (!form.ini.value || !form.fim.value) throw new Error('Informe início e fim.');
      if (form.ini.value > form.fim.value) throw new Error('O início precisa ser antes do fim.');
      const pos = datasPos(form.posini.value, form.posfim.value);
      await q(sb.from('periodos').insert({ ano: +form.ano.value, semestre: +form.sem.value, inicio: form.ini.value, fim: form.fim.value, semanas_letivas: +form.semletivas.value || 20, ...pos }));
      avisar('Período criado.');
      abrir('periodos');
    } catch (e) { mostrarErro(form.querySelector('#msg'), e); }
  });

  area.querySelectorAll('[data-visivel]').forEach((c) => c.addEventListener('change', async () => {
    // antes de publicar, roda a Auditoria: erro bloqueia; aviso deixa publicar mesmo assim
    if (c.checked) {
      c.disabled = true;
      let pode = false;
      try { pode = await conferirAntesDePublicar(periodos.find((p) => p.id === c.dataset.visivel)); }
      catch (e) { avisar(e.message, 'erro'); }
      c.disabled = false;
      if (!pode) { c.checked = false; return; }
    }
    try { await q(sb.from('periodos').update({ visivel_professor: c.checked }).eq('id', c.dataset.visivel)); avisar(c.checked ? 'Período liberado para os professores.' : 'Período ocultado dos professores.'); abrir('periodos'); }
    catch (e) { c.checked = !c.checked; avisar(e.message, 'erro'); }
  }));
  const arq = area.querySelector('#cal-arquivo');
  let calPeriodo = null;
  area.querySelectorAll('[data-cal-enviar]').forEach((b) => b.addEventListener('click', () => { calPeriodo = b.dataset.calEnviar; arq.click(); }));
  arq.addEventListener('change', async () => {
    const f = arq.files[0]; arq.value = '';
    if (!f || !calPeriodo) return;
    try { await enviarCalendario(calPeriodo, f); avisar('Calendário escolar publicado.'); abrir('periodos'); }
    catch (e) { avisar(e.message, 'erro'); }
  });
  area.querySelectorAll('[data-cal-ver]').forEach((b) => b.addEventListener('click', async () => {
    try { await abrirCalendario(b.dataset.calVer); } catch (e) { avisar(e.message, 'erro'); }
  }));
  area.querySelectorAll('[data-cal-remover]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Remover calendário?', 'Os professores deixam de ver o PDF deste período.', 'Remover', true))) return;
    try { await removerCalendario(b.dataset.calRemover); avisar('Calendário removido.'); abrir('periodos'); } catch (e) { avisar(e.message, 'erro'); }
  }));

  area.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => {
    const p = periodos.find((x) => x.id === b.dataset.editar);
    abrirDialogo({
      titulo: `Editar período ${periodoRotulo(p)}`,
      corpo: `<div class="linha-form" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <div class="campo"><label for="e-ini">Início</label><input id="e-ini" type="date" value="${p.inicio}" required></div>
        <div class="campo"><label for="e-fim">Fim</label><input id="e-fim" type="date" value="${p.fim}" required></div>
        <div class="campo"><label for="e-sem">Semanas letivas</label><input id="e-sem" type="number" min="1" max="30" value="${p.semanas_letivas}" required></div></div>
        <fieldset class="pos-cal"><legend>Calendário da pós-graduação <span class="muted">(em branco = igual à graduação)</span></legend>
          <div class="linha-form" style="grid-template-columns:repeat(2,minmax(0,1fr))">
            <div class="campo"><label for="e-posini">Início da pós</label><input id="e-posini" type="date" value="${p.pos_inicio || ''}"></div>
            <div class="campo"><label for="e-posfim">Fim da pós</label><input id="e-posfim" type="date" value="${p.pos_fim || ''}"></div></div></fieldset>
        <span class="muted" style="font-size:12.5px">As datas da graduação não mudam nada na pós, e vice-versa. Encontros de pós que ficarem fora das datas da pós aparecem na Auditoria.</span>`,
      aoConfirmar: async (dlg) => {
        const ini = dlg.querySelector('#e-ini').value, fim = dlg.querySelector('#e-fim').value;
        if (ini > fim) throw new Error('O início precisa ser antes do fim.');
        const pos = datasPos(dlg.querySelector('#e-posini').value, dlg.querySelector('#e-posfim').value);
        await q(sb.from('periodos').update({ inicio: ini, fim, semanas_letivas: +dlg.querySelector('#e-sem').value || 20, ...pos }).eq('id', p.id));
        avisar('Período atualizado.'); abrir('periodos');
      },
    });
  }));
}

async function conferirAntesDePublicar(p) {
  avisar(`Conferindo ${periodoRotulo(p)} na Auditoria…`, 'aviso');
  const [erros, an] = await Promise.all([rpc('auditoria', { p_periodo: p.id }), carregarAnalise(p)]);
  const avisos = [];
  for (const t of an.turmas) {
    const st = t.pos ? an.situacaoPos(t) : an.situacaoGrad(t);
    if (!t.pos && !st.aulas) avisos.push(`${t.rotulo}: turma sem nenhuma aula no horário.`);
    else for (const a of st.avisos) avisos.push(`${t.rotulo}: ${a}`);
    if (t.pos && !st.ofertas) avisos.push(`${t.rotulo}: nenhum módulo de pós planejado.`);
  }
  const lista = (xs) => `<ul style="margin:0;padding-left:20px;line-height:1.55;max-height:40vh;overflow:auto">${xs.slice(0, 30).map((x) => `<li>${esc(x)}</li>`).join('')}${xs.length > 30 ? `<li class="muted">e mais ${xs.length - 30}…</li>` : ''}</ul>`;
  if (erros.length) {
    abrirDialogo({
      titulo: `Ainda não dá para publicar ${periodoRotulo(p)}`, confirmar: 'Abrir a Auditoria',
      corpo: `<div class="alerta alerta-erro" style="margin:0">A Auditoria encontrou <strong>${erros.length} erro(s)</strong>. Corrija antes de liberar o período para os professores.</div>${lista(erros.map((e) => e.problema))}`,
      aoConfirmar: () => { location.href = 'auditoria.html'; },
    });
    return false;
  }
  if (avisos.length) {
    return confirmarLista(`Publicar ${periodoRotulo(p)} com pendências?`,
      `<div class="alerta alerta-aviso" style="margin:0">Nenhum erro, mas há <strong>${avisos.length} aviso(s)</strong> (por exemplo, turmas ou matérias incompletas). Os professores vão ver o horário como está.</div>${lista(avisos)}`,
      'Publicar mesmo assim');
  }
  return true;
}
function confirmarLista(titulo, corpo, rotulo) {
  return new Promise((resolve) => {
    let ok = false;
    const d = abrirDialogo({ titulo, corpo, confirmar: rotulo, aoConfirmar: () => { ok = true; } });
    d.querySelector('[data-cancelar]').textContent = 'Voltar e corrigir';
    d.addEventListener('close', () => resolve(ok));
  });
}

// início/fim da pós: os dois em branco (igual à graduação) ou os dois preenchidos
function datasPos(ini, fim) {
  if (!ini && !fim) return { pos_inicio: null, pos_fim: null };
  if (!ini || !fim) throw new Error('Para a pós, informe início e fim (ou deixe os dois em branco).');
  if (ini > fim) throw new Error('O início da pós precisa ser antes do fim da pós.');
  return { pos_inicio: ini, pos_fim: fim };
}

// ================= Dias não letivos =================
async function abaFeriados() {
  const periodos = await listarPeriodos();
  area.innerHTML = `
    <div class="alerta alerta-aviso">Cadastrar um dia não letivo nunca apaga nem move aulas já salvas. Se houver encontro de pós nesse dia, ele aparece na Auditoria para você remarcar. Para a graduação, informe o sábado da reposição: os professores são avisados e a tabela de dias letivos já mostra a troca. Se o calendário tiver menos semanas do que o necessário, use os sábados de compensação, mais abaixo.</div>
    <div class="duas-colunas" style="margin-top:16px">
      <section class="card larga">
        <div class="barra" style="border-bottom:1px solid var(--linha)"><div class="campo" style="width:160px"><label for="per">Período letivo</label><select id="per"></select></div></div>
        <div class="tabela-box" id="lista"></div>
        <div class="barra" id="conferencia" style="border-top:1px solid var(--linha);align-items:center"></div>
      </section>
      <section class="card larga">
        <div class="barra" style="border-bottom:1px solid var(--linha);justify-content:space-between;align-items:center">
          <div><h2 style="font-size:15px;margin:0">Sábados de compensação</h2>
          <span class="muted" style="font-size:12.5px">Sábado letivo sem feriado, para completar as semanas do calendário. Vale para todas as turmas de graduação.</span></div>
          <button class="btn" type="button" id="nova-comp">Adicionar sábado</button></div>
        <div class="tabela-box" id="lista-comp"></div>
      </section>
      <form class="card estreita painel" id="novo">
        <h2>Novo dia não letivo</h2>
        <div class="campo"><label for="data">Data</label><input id="data" type="date" required></div>
        <div class="campo"><label for="motivo">Motivo</label><input id="motivo" placeholder="Ex.: Recesso escolar" required></div>
        <div class="campo"><label for="repo">Reposição no sábado (opcional)</label><input id="repo" type="date">
          <span class="muted" style="font-size:12px">Só para dia de segunda a sexta. Vale para todas as turmas de graduação; a pós não muda.</span></div>
        <div id="msg" class="oculto" role="alert"></div>
        <button class="btn btn-p" type="submit">Adicionar</button>
      </form>
    </div>`;
  const sel = area.querySelector('#per');
  let periodoId = preencherPeriodos(sel, periodos);
  const form = area.querySelector('#novo');
  if (!periodoId) { area.querySelector('#lista').innerHTML = '<p class="muted" style="padding:16px">Crie um período primeiro.</p>'; form.querySelector('button').disabled = true; return; }

  async function listar() {
    const dias = await q(sb.from('v_dias_nao_letivos').select('*').eq('periodo_id', periodoId).order('data'));
    area.querySelector('#lista').innerHTML = `<table>
      <thead><tr><th>Data</th><th>Motivo</th><th>Reposição (graduação)</th><th>Encontros de pós nesse dia</th><th></th></tr></thead>
      <tbody>${dias.length ? dias.map((d) => {
        const dt = parseData(d.data);
        return `<tr><td class="num">${DIAS[diaIso(dt)].slice(0, 3)} ${ddmmaaaa(dt)}</td><td>${esc(d.motivo)}</td>
          <td>${diaIso(dt) > 5 ? '<span class="muted">—</span>' : d.reposicao_em ? `<span class="chip chip-red">Sáb. ${ddmmaaaa(parseData(d.reposicao_em))}</span>` : '<span class="muted">Sem reposição</span>'}</td>
          <td>${d.encontros_afetados ? `<span class="chip chip-erro">${d.encontros_afetados} para remarcar</span>` : '<span class="muted">Nenhum</span>'}</td>
          <td><div class="acoes">${diaIso(dt) <= 5 ? `<button class="btn btn-s" data-repo="${d.id}">Reposição</button>` : ''}<button class="btn btn-s" data-remover="${d.id}">Remover</button></div></td></tr>`;
      }).join('') : '<tr><td colspan="5" class="muted">Nenhum dia não letivo neste período.</td></tr>'}</tbody></table>`;
    area.querySelectorAll('[data-repo]').forEach((b) => b.addEventListener('click', () => {
      const d = dias.find((x) => x.id === b.dataset.repo);
      abrirDialogo({
        titulo: `Reposição de ${ddmmaaaa(parseData(d.data))}`,
        corpo: `<div class="campo"><label for="r-data">Sábado da reposição</label><input id="r-data" type="date" value="${d.reposicao_em || ''}"></div>
          <span class="muted" style="font-size:12.5px">Deixe em branco para tirar a reposição.</span>`,
        aoConfirmar: async (dlg) => {
          await q(sb.from('dias_nao_letivos').update({ reposicao_em: dlg.querySelector('#r-data').value || null }).eq('id', d.id));
          avisar('Reposição atualizada.'); listar();
        },
      });
    }));
    conferir();
    listarComp();
    area.querySelectorAll('[data-remover]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmar('Remover dia não letivo?', 'O dia volta a ser letivo para a pós.', 'Remover'))) return;
      try { await q(sb.from('dias_nao_letivos').delete().eq('id', b.dataset.remover)); avisar('Dia removido.'); listar(); }
      catch (e) { avisar(e.message, 'erro'); }
    }));
  }
  // sábados de compensação (sem feriado)
  async function listarComp() {
    const comp = await q(sb.from('compensacoes').select('*').eq('periodo_id', periodoId).order('data'));
    area.querySelector('#lista-comp').innerHTML = `<table>
      <thead><tr><th>Sábado</th><th>Vale como</th><th>Motivo</th><th></th></tr></thead>
      <tbody>${comp.length ? comp.map((c) => `<tr><td class="num">Sáb ${ddmmaaaa(parseData(c.data))}</td><td><span class="chip chip-ok">${DIAS[c.dia_semana]}</span></td>
        <td>${esc(c.motivo || '—')}</td><td><div class="acoes"><button class="btn btn-s" data-comp-remover="${c.id}">Remover</button></div></td></tr>`).join('')
        : '<tr><td colspan="4" class="muted">Nenhum sábado de compensação neste período.</td></tr>'}</tbody></table>`;
    area.querySelectorAll('[data-comp-remover]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmar('Remover sábado de compensação?', 'O sábado deixa de contar como dia letivo.', 'Remover', true))) return;
      try { await q(sb.from('compensacoes').delete().eq('id', b.dataset.compRemover)); avisar('Sábado de compensação removido.'); listar(); }
      catch (e) { avisar(e.message, 'erro'); }
    }));
  }
  area.querySelector('#nova-comp').addEventListener('click', () => {
    abrirDialogo({
      titulo: 'Sábado de compensação', confirmar: 'Adicionar',
      corpo: `<div class="linha-form">
          <div class="campo"><label for="c-data">Sábado</label><input id="c-data" type="date" required></div>
          <div class="campo"><label for="c-dia">Vale como</label><select id="c-dia">${[1, 2, 3, 4, 5].map((d) => `<option value="${d}">${DIAS[d]}</option>`).join('')}</select></div></div>
        <div class="campo"><label for="c-motivo">Motivo (opcional)</label><input id="c-motivo" placeholder="Ex.: Compensação do calendário 2027"></div>
        <span class="muted" style="font-size:12.5px">As turmas de graduação têm, nesse sábado, as aulas do dia escolhido. Os professores são avisados em Minhas aulas.</span>`,
      aoConfirmar: async (dlg) => {
        const data = dlg.querySelector('#c-data').value;
        if (!data) throw new Error('Escolha o sábado.');
        await q(sb.from('compensacoes').insert({ periodo_id: periodoId, data, dia_semana: Number(dlg.querySelector('#c-dia').value), motivo: dlg.querySelector('#c-motivo').value.trim() || null }));
        avisar('Sábado de compensação adicionado.'); listar();
      },
    });
  });

  // conferência: dias letivos de cada dia da semana x semanas letivas
  async function conferir() {
    const box = area.querySelector('#conferencia');
    const p = periodos.find((x) => x.id === periodoId);
    try {
      const c = contarPorDia(await carregarDiasLetivos(periodoId));
      const alvo = p.semanas_letivas;
      box.innerHTML = `<strong style="font-size:13px">Dias letivos</strong>${[1, 2, 3, 4, 5].map((d) => {
        const falta = alvo - c[d];
        return `<span class="chip ${falta > 0 ? 'chip-aviso' : 'chip-ok'}" title="${falta > 0 ? `Falta${falta > 1 ? 'm' : ''} ${falta} reposição(ões)` : 'Completo'}">${DIAS[d].slice(0, 3)} ${c[d]} de ${alvo}</span>`;
      }).join('')}<button type="button" class="btn btn-s" id="ver-dias" style="margin-left:auto">Ver tabela</button>`;
      box.querySelector('#ver-dias').addEventListener('click', () => abrirDiasLetivos(p));
    } catch (e) { box.innerHTML = `<span class="muted">${esc(e.message)}</span>`; }
  }
  sel.addEventListener('change', () => { periodoId = sel.value; listar(); });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const p = periodos.find((x) => x.id === periodoId);
      if (!form.data.value) throw new Error('Informe a data.');
      const de = [p.inicio, p.pos_inicio || p.inicio].sort()[0], ate = [p.fim, p.pos_fim || p.fim].sort()[1];
      if (form.data.value < de || form.data.value > ate) throw new Error(`A data precisa estar dentro do período ${periodoRotulo(p)} (graduação ou pós).`);
      if (form.repo.value && (form.data.value < p.inicio || form.data.value > p.fim)) throw new Error('Reposição no sábado só vale para dias dentro do calendário da graduação.');
      if (!form.motivo.value.trim()) throw new Error('Informe o motivo.');
      const repo = form.repo.value || null;
      if (repo && diaIso(parseData(form.data.value)) > 5) throw new Error('Reposição só vale para dia de segunda a sexta.');
      await q(sb.from('dias_nao_letivos').insert({ periodo_id: periodoId, data: form.data.value, motivo: form.motivo.value.trim(), reposicao_em: repo }));
      form.reset(); avisar('Dia não letivo adicionado.'); listar();
    } catch (e) { mostrarErro(form.querySelector('#msg'), e); }
  });
  listar();
}

// ================= Horários =================
async function abaHorarios() {
  const [grad, pos] = await Promise.all([
    q(sb.from('horarios_graduacao').select('*').order('tipo_dia', { ascending: false }).order('numero')),
    q(sb.from('horarios_pos').select('*')),
  ]);
  const linhaGrad = (h) => `<div class="linha-form" style="grid-template-columns:110px 1fr 1fr;align-items:center">
    <span>${h.numero}ª aula</span>
    <input type="time" aria-label="${h.numero}ª aula início" data-g="${h.tipo_dia}|${h.numero}|inicio" value="${h.inicio.slice(0, 5)}">
    <input type="time" aria-label="${h.numero}ª aula fim" data-g="${h.tipo_dia}|${h.numero}|fim" value="${h.fim.slice(0, 5)}"></div>`;
  const nomesPos = { '10_semanas': '10 semanas', '8_semanas': '8 semanas', manha: 'Sábado manhã', tarde: 'Sábado tarde', manha_9: 'Sábado manhã · 9 aulas', tarde_9: 'Sábado tarde · 9 aulas' };
  const ordemPos = ['10_semanas', '8_semanas', 'manha', 'tarde', 'manha_9', 'tarde_9'];
  area.innerHTML = `
    <div class="duas-colunas">
      <section class="card estreita painel">
        <h2>Graduação · noite (50 min)</h2>
        ${grad.filter((h) => h.tipo_dia === 'semana').map(linhaGrad).join('')}
        <h2 style="margin-top:8px">Graduação · sábado (EAD e Extensão)</h2>
        ${grad.filter((h) => h.tipo_dia === 'sabado').map(linhaGrad).join('')}
      </section>
      <section class="card estreita painel">
        <h2>Pós-graduação</h2>
        <p class="muted" style="margin:0;font-size:12.5px">"Minutos de aula" é o tempo efetivo (sem intervalo) usado na carga docente.</p>
        <div class="linha-form" style="grid-template-columns:130px 1fr 1fr 1fr;font-size:12px;font-weight:600;color:var(--texto-suave)"><span>Formato</span><span>Início</span><span>Fim</span><span>Minutos de aula</span></div>
        ${ordemPos.map((f) => pos.find((p) => p.formato === f)).filter(Boolean).map((p) => `
          <div class="linha-form" style="grid-template-columns:130px 1fr 1fr 1fr;align-items:center">
            <span>${nomesPos[p.formato]}</span>
            <input type="time" aria-label="${nomesPos[p.formato]} início" data-p="${p.formato}|inicio" value="${p.inicio.slice(0, 5)}">
            <input type="time" aria-label="${nomesPos[p.formato]} fim" data-p="${p.formato}|fim" value="${p.fim.slice(0, 5)}">
            <input type="number" min="1" aria-label="${nomesPos[p.formato]} minutos" data-p="${p.formato}|minutos_aula" value="${p.minutos_aula}"></div>`).join('')}
        <div id="msg" class="oculto" role="alert"></div>
        <button class="btn btn-p" type="button" id="salvar" style="align-self:flex-start">Salvar horários</button>
        <p class="muted" style="margin:0;font-size:12.5px">Mudanças valem para as próximas alocações. Aulas já salvas usam os novos horários na exibição; confira a Auditoria depois de alterar.</p>
      </section>
    </div>`;
  area.querySelector('#salvar').addEventListener('click', async () => {
    const msg = area.querySelector('#msg');
    try {
      const g = {}; area.querySelectorAll('[data-g]').forEach((i) => { const [t, n, c] = i.dataset.g.split('|'); (g[`${t}|${n}`] ??= { tipo_dia: t, numero: +n })[c] = i.value; });
      const p = {}; area.querySelectorAll('[data-p]').forEach((i) => { const [f, c] = i.dataset.p.split('|'); (p[f] ??= { formato: f })[c] = c === 'minutos_aula' ? +i.value : i.value; });
      for (const h of [...Object.values(g), ...Object.values(p)]) if (!h.inicio || !h.fim || h.inicio >= h.fim) throw new Error('Cada horário precisa ter início antes do fim.');
      await q(sb.from('horarios_graduacao').upsert(Object.values(g)));
      await q(sb.from('horarios_pos').upsert(Object.values(p)));
      avisar('Horários salvos.');
      msg.classList.add('oculto');
    } catch (e) { mostrarErro(msg, e); }
  });
}

// ================= Ambientes =================
async function abaAmbientes() {
  const amb = await q(sb.from('v_ambientes_uso').select('*').order('nome'));
  area.innerHTML = `
    <div class="alerta alerta-aviso">Ambientes são criados quando você digita o nome numa aula. Aqui você renomeia ou junta ambientes duplicados (ex.: "Lab 3" e "Lab. 03"). Matéria em duas salas não precisa de um ambiente combinado: na aula, informe "Lab 12 + Lab 14". Ambiente sem uso pode ser excluído.</div>
    <section class="card tabela-box" style="margin-top:16px"><table>
      <thead><tr><th>Ambiente</th><th style="text-align:right">Aulas de graduação</th><th style="text-align:right">Encontros de pós</th><th></th></tr></thead>
      <tbody>${amb.length ? amb.map((a) => `<tr><td>${esc(a.nome)}</td><td class="num" style="text-align:right">${a.aulas}</td><td class="num" style="text-align:right">${a.encontros}</td>
        <td><div class="acoes"><button class="btn btn-s" data-renomear="${a.id}">Renomear</button><button class="btn btn-s" data-juntar="${a.id}">Juntar com…</button>
        ${a.aulas + a.encontros === 0 ? `<button class="btn btn-s" data-excluir="${a.id}">Excluir</button>` : ''}</div></td></tr>`).join('')
        : '<tr><td colspan="4" class="muted">Nenhum ambiente ainda. Eles aparecem quando você salva aulas com ambiente.</td></tr>'}</tbody></table></section>`;

  area.querySelectorAll('[data-renomear]').forEach((b) => b.addEventListener('click', () => {
    const a = amb.find((x) => x.id === b.dataset.renomear);
    abrirDialogo({
      titulo: 'Renomear ambiente',
      corpo: `<div class="campo"><label for="n">Nome</label><input id="n" value="${esc(a.nome)}" required></div>`,
      aoConfirmar: async (dlg) => {
        const nome = dlg.querySelector('#n').value.trim().replace(/\s+/g, ' ');
        if (!nome) throw new Error('Informe o nome.');
        try { await q(sb.from('ambientes').update({ nome }).eq('id', a.id)); }
        catch (e) { if (e.codigo === '23505') throw new Error('Já existe um ambiente com esse nome. Use "Juntar com…".'); throw e; }
        avisar('Ambiente renomeado.'); abrir('ambientes');
      },
    });
  }));
  area.querySelectorAll('[data-juntar]').forEach((b) => b.addEventListener('click', () => {
    const a = amb.find((x) => x.id === b.dataset.juntar);
    const outros = amb.filter((x) => x.id !== a.id);
    if (!outros.length) { avisar('Não há outro ambiente para juntar.', 'aviso'); return; }
    abrirDialogo({
      titulo: `Juntar "${a.nome}" com…`,
      corpo: `<div class="campo"><label for="d">Ambiente que fica</label><select id="d">${outros.map((o) => `<option value="${o.id}">${esc(o.nome)}</option>`).join('')}</select></div>
        <p class="muted" style="margin:0;font-size:13px">Todas as aulas de "${esc(a.nome)}" passam para o ambiente escolhido e "${esc(a.nome)}" deixa de existir. Se isso criar choque de horário, nada é alterado.</p>`,
      confirmar: 'Juntar',
      aoConfirmar: async (dlg) => { await rpc('juntar_ambientes', { p_origem: a.id, p_destino: dlg.querySelector('#d').value }); avisar('Ambientes juntados.'); abrir('ambientes'); },
    });
  }));
  area.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Excluir ambiente?', 'Ele não tem nenhuma aula.', 'Excluir'))) return;
    try { await q(sb.from('ambientes').delete().eq('id', b.dataset.excluir)); avisar('Ambiente excluído.'); abrir('ambientes'); }
    catch (e) { avisar(e.message, 'erro'); }
  }));
}
