/* ============================================================
   NOVA VENDA — cadastro do cliente + vários serviços na mesma venda
   Cada serviço vira um contrato (com o mesmo saleId), para a receita
   por produto, o MRR e as cobranças continuarem corretos.
   ============================================================ */
const SALE_CUR = [{ v: 'BRL', l: 'R$ Real' }, { v: 'USD', l: 'US$ Dólar' }, { v: 'EUR', l: '€ Euro' }];
const PARC = [1, 2, 3, 4, 5, 6, 10, 12];
function newLine(p, cur, date) {
  const same = (p.currency || 'BRL') === cur;
  return { key: uid(), productId: p.id, label: '', kind: p.kind || 'recorrente', value: same && p.price ? String(p.price) : '', listPrice: p.price || '', listCur: p.currency || 'BRL',
    payDay: '10', startDate: date, firstDue: date, fidelity: '', setupValue: same && p.setup ? String(p.setup) : '', setupInstallments: 1, setupFirstDue: date, showSetup: !!(same && p.setup),
    installments: 1, downPayment: '', downDate: date };
}
function lineToContract(l, base) {
  const proj = l.kind === 'projeto';
  return Object.assign({}, base, {
    productId: l.productId, kind: l.kind, value: n0(l.value),
    notes: [l.label, base.notes].filter(Boolean).join(' · '),
    startDate: proj ? base.startDate : (l.startDate || base.startDate), firstDue: l.firstDue || base.startDate,
    payDay: n0(l.payDay) || parseD(l.firstDue || base.startDate).getDate(), fidelity: l.fidelity,
    installments: proj ? Math.max(1, n0(l.installments)) : 1,
    downPayment: proj ? n0(l.downPayment) : 0, downDate: proj && n0(l.downPayment) ? (l.downDate || base.startDate) : '',
    setupValue: !proj && l.showSetup ? n0(l.setupValue) : 0, setupInstallments: Math.max(1, n0(l.setupInstallments)), setupFirstDue: l.setupFirstDue || l.firstDue || base.startDate
  });
}

function SaleForm({ init, onClose, onSaved, deal }) {
  const db = useDB(); const S = db.S;
  const clients = vals(db.clients).filter(c => !c.mergedInto && c.name).sort((a, b) => a.name.localeCompare(b.name));
  const init0 = init || {};
  const [cl, setCl] = useState(() => {
    const ex = init0.clientId ? db.clients[init0.clientId] : clients.find(c => init0.clientName && c.name.toLowerCase() === String(init0.clientName).toLowerCase());
    return ex ? { mode: 'existing', clientId: ex.id } : { mode: 'new', name: init0.clientName || '', contact: (deal && deal.name !== init0.clientName ? deal.name : '') || '', phone: init0.phone || '', email: init0.email || '', document: '', country: 'BR', city: '', segment: '', instagram: '', createOps: true };
  });
  const C = k => v => setCl(p => ({ ...p, [k]: v }));
  const [s, setS] = useState(() => ({ currency: 'BRL', fxRate: '', billing: S.asaas.enabled ? 'asaas' : 'manual', asaasBilling: '', method: 'pix', payLink: '', payInstructions: '', reminderLang: 'en', startDate: today(), channelId: init0.channelId || '', ownerId: init0.ownerId || CURRENT_USER.id, notes: '' }));
  const F = k => v => setS(p => ({ ...p, [k]: v }));
  const [lines, setLines] = useState(() => {
    const p = init0.productId && prodOf(S, init0.productId);
    if (!p) return [];
    const l = newLine(p, 'BRL', today()); if (init0.value) l.value = String(init0.value); if (init0.setupValue) { l.setupValue = String(init0.setupValue); l.showSetup = true; }
    return [l];
  });
  const L = (key, k) => v => setLines(ls => ls.map(l => (l.key === key ? { ...l, [k]: v } : l)));
  const prods = S.products.filter(p => !p.legacy && !p.hidden);
  const toggleProd = id => setLines(ls => {
    if (ls.some(l => l.productId === id)) return ls.filter(l => l.productId !== id);
    const p = prodOf(S, id) || {};
    const auto = !ls.length && p.currency && p.currency !== 'BRL' && p.currency !== s.currency; // ex.: Tráfego EUA já vem em dólar
    if (auto) setS(x => ({ ...x, currency: p.currency }));
    return ls.concat(newLine(p, auto ? p.currency : s.currency, s.startDate));
  });
  const exterior = s.currency !== 'BRL';
  const sym = CURRENCIES[s.currency] || s.currency;
  const rate = exterior ? (n0(s.fxRate) > 0 ? n0(s.fxRate) : n0(S.fx[s.currency])) : 1;
  const exCl = cl.mode === 'existing' ? db.clients[cl.clientId] : null;
  const doc = cl.mode === 'existing' ? (cl.document != null ? cl.document : (exCl && exCl.document) || '') : cl.document;
  const base = () => ({
    billing: exterior ? 'exterior' : s.billing, asaasBilling: s.asaasBilling, method: s.method, currency: s.currency, fxRate: exterior && n0(s.fxRate) > 0 ? n0(s.fxRate) : '',
    payLink: s.payLink, payInstructions: s.payInstructions, reminderLang: s.reminderLang, email: cl.mode === 'new' ? cl.email : (exCl && exCl.email) || '',
    startDate: s.startDate, channelId: s.channelId, ownerId: s.ownerId, notes: s.notes
  });
  const preview = useMemo(() => {
    const b = base(); const out = [];
    lines.forEach(l => { if (!n0(l.value)) return; const c = Object.assign({ id: 'pv' + l.key }, lineToContract(l, b)); if (c.kind === 'recorrente') c.endDate = '';
      invoicesOf(c, {}, addMonths(ymOf(c.firstDue || today()), 2)).filter(i => i.kind !== 'mensal' || i.n <= 3).forEach(i => out.push({ ...i, prod: prodName(S, l.productId).split(' (')[0] })); });
    return out.sort((a, b) => a.due.localeCompare(b.due));
  }, [lines, s, cl]);
  const totals = { mrr: sum(lines.filter(l => l.kind === 'recorrente'), l => n0(l.value)), proj: sum(lines.filter(l => l.kind === 'projeto'), l => n0(l.value)), setup: sum(lines.filter(l => l.kind === 'recorrente' && l.showSetup), l => n0(l.setupValue)) };

  const save = async () => {
    const name = cl.mode === 'existing' ? (exCl || {}).name : (cl.name || '').trim();
    if (!name) return toast('Informe o cliente.');
    if (!lines.length) return toast('Escolha pelo menos um serviço.');
    const bad = lines.find(l => !(n0(l.value) > 0)); if (bad) return toast('Digite o valor de ' + prodName(S, bad.productId) + '.');
    const badDown = lines.find(l => l.kind === 'projeto' && n0(l.downPayment) >= n0(l.value)); if (badDown) return toast('A entrada de ' + prodName(S, badDown.productId) + ' é maior ou igual ao valor total.');
    if (!exterior && s.billing === 'asaas' && !onlyDigits(doc) && !confirm('Sem CPF/CNPJ não dá para emitir no Asaas. Salvar mesmo assim e completar depois?')) return;
    let clientId;
    if (cl.mode === 'existing') {
      clientId = cl.clientId;
      const patch = {}; if (doc && doc !== exCl.document) patch.document = doc;
      if (Object.keys(patch).length) store.put('clients', Object.assign({}, exCl, patch));
      // cliente que já tem espaço na operação: acrescenta as abas dos novos serviços
      if (String(clientId).startsWith('v6c_')) {
        const list = asArr(await docLoad(V6('clients'), true)); const oc = list.find(x => 'v6c_' + x.id === clientId);
        if (oc && Array.isArray(oc.tabs)) { const add = new Set(oc.tabs); lines.forEach(l => (PROD_TABS[l.productId] || []).forEach(x => add.add(x))); const tabs = WS_TABS.map(x => x.v).filter(v => add.has(v)); if (tabs.length !== oc.tabs.length) await docSave(V6('clients'), list.map(x => (x.id === oc.id ? { ...x, tabs } : x))); }
      }
    } else {
      const dup = clients.find(c => c.name.toLowerCase() === name.toLowerCase());
      if (dup && !confirm('Já existe um cliente chamado "' + dup.name + '". Usar esse cadastro em vez de criar outro?')) return;
      if (dup) clientId = dup.id;
      else {
        const info = { name, contact: cl.contact, phone: cl.phone, email: cl.email, document: cl.document, country: cl.country, city: cl.city, segment: cl.segment, instagram: cl.instagram, channelId: s.channelId, since: s.startDate };
        if (cl.createOps) {
          const list = asArr(await docLoad(V6('clients'), true));
          const set = new Set(); lines.forEach(l => (PROD_TABS[l.productId] || []).forEach(x => set.add(x)));
          const tabs = WS_TABS.map(x => x.v).filter(v => set.has(v));
          const id6 = await createOpsClient({ name, segment: cl.segment, stage: 'kickoff', responsible: 'consultora', responsible2: '', onedrive: '', notes: '', code: genCode(), modulos: [], funnel: 'consultivo', tabs: tabs.length ? tabs : ['briefing'] }, list, v => docSave(V6('clients'), v));
          if (!id6) return toast('Não consegui criar o cliente na operação agora. Nada foi salvo; tente de novo.');
          clientId = 'v6c_' + id6; store.put('clients', Object.assign({ id: clientId }, info));
        } else clientId = store.put('clients', info).id;
      }
    }
    const b = Object.assign(base(), { clientId, clientName: name, saleId: uid() });
    if (deal) b.dealId = deal.id;
    const saved = lines.map(l => store.put('contracts', lineToContract(l, b)));
    if (deal && deal.stage !== 'ganho') store.put('deals', Object.assign({}, deal, stagePatch(deal, 'ganho'), { contractId: saved[0].id, clientId }, logActivity(deal, 'nota', 'Venda fechada: ' + lines.map(l => prodName(S, l.productId) + ' ' + moneyCur(n0(l.value), s.currency)).join(' + '))));
    toast((deal ? '🎉 ' : '') + 'Venda registrada: ' + lines.length + ' serviço(s). As cobranças já estão em Recebíveis.' + (cl.mode === 'new' && cl.createOps ? ' Cliente criado também em Clientes · operação.' : ''), null, 7000);
    onSaved && onSaved(saved[0]); onClose();
  };

  const LineCard = l => {
    const p = prodOf(S, l.productId) || {}; const proj = l.kind === 'projeto';
    const rest = n0(l.value) - n0(l.downPayment); const n = Math.max(1, n0(l.installments));
    return html`<div class="card tight mb12" key=${l.key} style=${{ borderLeft: '3px solid var(--primary-2)' }}>
      <div class="row wrap mb8" style=${{ gap: 8 }}><b style=${{ flex: 1 }}>${p.name || l.productId}</b>
        ${l.listPrice ? html`<span class="xs faint">tabela ${moneyCur(l.listPrice, l.listCur)}</span>` : ''}
        <${Seg} v=${l.kind} on=${L(l.key, 'kind')} opts=${[{ v: 'recorrente', l: 'Mensal' }, { v: 'projeto', l: 'Valor fechado' }]}/>
        <${Btn} sz="xs" v="ghost" icon="x" on=${() => toggleProd(l.productId)} title="Tirar este serviço"/></div>
      <div class="form c3">
        <${Input} type="number" min="0" pre=${sym} label=${proj ? 'Valor total' : 'Mensalidade'} v=${l.value} on=${L(l.key, 'value')} hint=${p.allowDiscount ? 'Digite o valor negociado (com ou sem desconto)' : 'Digite o valor que você vendeu'}/>
        ${proj ? html`
          <${Input} type="number" min="0" pre=${sym} label="Entrada / sinal (opcional)" v=${l.downPayment} on=${v => setLines(ls => ls.map(x => (x.key !== l.key ? x : { ...x, downPayment: v, firstDue: n0(v) > 0 && x.firstDue === x.downDate ? addMonthsDate(x.downDate, 1) : x.firstDue })))} hint="O restante é dividido nas parcelas"/>
          <${Input} type="date" label="Data da entrada" v=${l.downDate} on=${L(l.key, 'downDate')}/>
          <${Field} cls="span2" label=${n0(l.downPayment) > 0 ? 'Parcelas do restante' : 'Parcelas'}><div class="row wrap"><${Chips} v=${Number(l.installments)} on=${v => L(l.key, 'installments')(v || 1)} opts=${PARC.map(k => ({ v: k, l: k === 1 ? 'À vista' : k + 'x' }))}/><input class="inp sm" style=${{ width: 64 }} type="number" min="1" value=${l.installments} onChange=${e => L(l.key, 'installments')(e.target.value)}/></div></${Field}>
          <${Input} type="date" label="1ª parcela" v=${l.firstDue} on=${L(l.key, 'firstDue')}/>
          ${n0(l.value) > 0 && html`<div class="span3 small" style=${{ color: 'var(--primary)' }}>${n0(l.downPayment) > 0 ? html`Entrada de <b>${moneyCur(n0(l.downPayment), s.currency)}</b> + ` : ''}<b>${n}x de ${moneyCur(rest / n, s.currency)}</b> = ${moneyCur(n0(l.value), s.currency)}</div>`}`
        : html`
          <${Input} type="number" min="1" max="31" label="Dia de vencimento" v=${l.payDay} on=${L(l.key, 'payDay')}/>
          <${Input} type="date" label="1º vencimento" v=${l.firstDue} on=${L(l.key, 'firstDue')}/>
          <${Input} type="date" label="Início do contrato" v=${l.startDate} on=${L(l.key, 'startDate')} hint="Conta como venda e MRR neste mês"/>
          <${Input} type="number" min="0" label="Fidelidade (meses)" v=${l.fidelity} on=${L(l.key, 'fidelity')} ph="Ex: 6"/>
          <${Field} label="Setup / implantação">${l.showSetup ? html`<div class="row"><${Input} type="number" min="0" pre=${sym} v=${l.setupValue} on=${L(l.key, 'setupValue')}/><${Btn} sz="xs" v="ghost" icon="x" on=${() => L(l.key, 'showSetup')(false)}/></div>` : html`<${Btn} sz="sm" icon="plus" on=${() => L(l.key, 'showSetup')(true)}>Adicionar setup</${Btn}>`}</${Field}>
          ${l.showSetup && html`<${Input} type="number" min="1" label="Parcelas do setup" v=${l.setupInstallments} on=${L(l.key, 'setupInstallments')}/><${Input} type="date" label="1ª parcela do setup" v=${l.setupFirstDue} on=${L(l.key, 'setupFirstDue')}/>`}`}
        <${Input} cls="span3" label="Descrição (opcional)" v=${l.label} on=${L(l.key, 'label')} ph="Ex: Consultoria 360 com 4 encontros extras"/>
      </div></div>`;
  };

  return html`<${Modal} size="lg" title=${deal ? 'Registrar venda: ' + deal.name : 'Nova venda'} onClose=${onClose}
    footer=${html`<span class="small muted" style=${{ flex: 1 }}>${lines.length} serviço(s)${totals.mrr ? ' · ' + moneyCur(totals.mrr, s.currency) + '/mês' : ''}${totals.proj ? ' · ' + moneyCur(totals.proj, s.currency) + ' em projetos' : ''}${totals.setup ? ' · setup ' + moneyCur(totals.setup, s.currency) : ''}</span><${Btn} on=${onClose}>Cancelar</${Btn}><${Btn} v="pri" on=${save}>Registrar venda</${Btn}>`}>

    <div class="xs b faint mb8">1 · CLIENTE</div>
    <div class="row wrap mb12"><${Seg} v=${cl.mode} on=${m => setCl(p => ({ ...p, mode: m }))} opts=${[{ v: 'new', l: 'Cliente novo', icon: 'plus' }, { v: 'existing', l: 'Já é cliente', icon: 'users' }]}/></div>
    ${cl.mode === 'existing' ? html`<div class="form c2 mb16">
        <${Select} label="Cliente" v=${cl.clientId || ''} on=${C('clientId')} ph="Escolha…" opts=${clients.map(c => ({ v: c.id, l: c.name }))}/>
        <${Input} label="CPF / CNPJ" v=${doc} on=${C('document')} ph=${exterior ? 'opcional' : 'para o Asaas'}/>
      </div>`
    : html`<div class="form c3 mb16">
        <${Input} cls="span2" label="Nome do cliente / empresa *" v=${cl.name} on=${C('name')} autoFocus=${!cl.name}/>
        <${Input} label="Responsável (contato)" v=${cl.contact} on=${C('contact')}/>
        <${Input} label="WhatsApp" v=${cl.phone} on=${C('phone')} ph="(11) 99999-9999"/>
        <${Input} label="E-mail" v=${cl.email} on=${C('email')}/>
        <${Input} label="CPF / CNPJ" v=${cl.document} on=${C('document')} ph=${exterior ? 'opcional' : 'para o Asaas'}/>
        <${Select} label="País" v=${cl.country} on=${C('country')} opts=${[{ v: 'BR', l: 'Brasil' }, { v: 'exterior', l: 'Exterior' }]}/>
        <${Input} label="Cidade / estado" v=${cl.city} on=${C('city')}/>
        <${Input} label="Segmento" v=${cl.segment} on=${C('segment')} ph="Ex: Estética"/>
        <${Input} label="Instagram" v=${cl.instagram} on=${C('instagram')} ph="@perfil"/>
        <div class="span2" style=${{ alignSelf: 'end', paddingBottom: 8 }}><${Toggle} v=${cl.createOps} on=${C('createOps')} label="Criar também em Clientes · operação (espaço do cliente, código do portal e checklist de kick-off)"/></div>
      </div>`}

    <div class="xs b faint mb8">2 · SERVIÇOS VENDIDOS (pode marcar mais de um)</div>
    <div class="row wrap mb12" style=${{ gap: 10 }}><span class="small muted">Moeda:</span><${Seg} v=${s.currency} on=${F('currency')} opts=${SALE_CUR}/>
      ${exterior && html`<span class="xs faint">cotação de hoje: ${sym} 1 = ${money2(n0(S.fx[s.currency]))}</span>`}</div>
    <${Chips} multi=${true} v=${lines.map(l => l.productId)} on=${ids => { const cur = lines.map(l => l.productId); const diff = ids.find(x => !cur.includes(x)) || cur.find(x => !ids.includes(x)); if (diff) toggleProd(diff); }} opts=${prods.map(p => ({ v: p.id, l: p.name }))}/>
    <div class="mt12">${lines.map(LineCard)}</div>
    ${!lines.length && html`<div class="callout info mt12"><${Icon} n="zap" s=${16}/><div>Marque os serviços acima. Cada um abre um quadro para você digitar o valor que vendeu e como vai ser pago.</div></div>`}

    <div class="xs b faint mb8 mt16">3 · COMO VAI SER COBRADO</div>
    <div class="form c3 mb16">
      ${exterior ? html`
        <${Input} type="number" min="0" label="Cotação fixa (opcional)" v=${s.fxRate} on=${v => F('fxRate')(n0(v) < 0 ? '' : v)} hint=${'Vazio = cotação do dia (' + sym + ' 1 = ' + money2(n0(S.fx[s.currency])) + ')'}/>
        <${Input} cls="span2" label="Link de pagamento" v=${s.payLink} on=${F('payLink')} ph="Wise, PayPal, Stripe…"/>
        <${Select} label="Idioma do lembrete" v=${s.reminderLang} on=${F('reminderLang')} opts=${[{ v: 'en', l: 'English' }, { v: 'es', l: 'Español' }, { v: 'pt', l: 'Português' }]}/>
        <${Textarea} cls="span2" label="Instruções de pagamento (vão no lembrete)" v=${s.payInstructions} on=${F('payInstructions')} rows=${2}/>`
      : html`
        <${Field} cls="span2" label="Onde cobrar"><${Seg} v=${s.billing} on=${F('billing')} opts=${[{ v: 'asaas', l: 'Asaas (boleto · Pix · cartão)' }, { v: 'manual', l: 'Manual' }]}/></${Field}>
        ${s.billing === 'asaas' ? html`<${Select} label="Forma no Asaas" v=${s.asaasBilling} on=${F('asaasBilling')} ph="Padrão" opts=${[{ v: 'UNDEFINED', l: 'Cliente escolhe' }, { v: 'PIX', l: 'Pix' }, { v: 'BOLETO', l: 'Boleto' }, { v: 'CREDIT_CARD', l: 'Cartão de crédito' }]}/>` : html`<${Select} label="Forma de pagamento" v=${s.method} on=${F('method')} opts=${METHODS}/>`}`}
      <${Input} type="date" label="Data da venda" v=${s.startDate} on=${v => { setS(x => ({ ...x, startDate: v })); setLines(ls => ls.map(l => ({ ...l, startDate: l.startDate === s.startDate ? v : l.startDate, firstDue: l.firstDue === s.startDate ? v : l.firstDue, downDate: l.downDate === s.startDate ? v : l.downDate }))); }}/>
      <${Select} label="Canal de origem (p/ CAC)" v=${s.channelId} on=${F('channelId')} ph="—" opts=${S.channels.map(c => ({ v: c.id, l: c.name }))}/>
      <${Select} label="Vendedor" v=${s.ownerId} on=${F('ownerId')} opts=${S.team.map(t => ({ v: t.id, l: t.name }))}/>
      <${Input} cls="span3" label="Observações" v=${s.notes} on=${F('notes')}/>
    </div>

    <div class="card tight" style=${{ background: 'var(--surface-2)' }}>
      <div class="row between mb8"><b class="small">Prévia das cobranças</b><span class="xs faint">mensalidades: os 3 primeiros meses</span></div>
      ${preview.map(i => html`<div key=${i.id} class="row between small" style=${{ padding: '3px 0', gap: 10 }}><span>${fdate(i.due)} · <b>${i.prod}</b> · ${i.label}</span><b class="num">${i.currency && i.currency !== 'BRL' ? moneyCur(i.amountOrig != null ? i.amountOrig : i.amount, i.currency) + (i.amountOrig != null ? ' ≈ ' + money(i.amount) : '') : money2(i.amount)}</b></div>`)}
      ${!preview.length && html`<div class="small muted">As cobranças aparecem aqui assim que você digitar os valores.</div>`}
      ${exterior && preview.length > 0 && html`<div class="xs faint mt8">Valores em reais pela cotação ${n0(s.fxRate) > 0 ? 'fixa' : 'de hoje'} (${sym} 1 = ${money2(rate)}). Cliente em ${s.currency} não é cobrado pelo Asaas: o sistema gera lembretes com o link de pagamento.</div>`}
    </div>
  </${Modal}>`;
}
