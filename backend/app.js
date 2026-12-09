// =========================================================================
// 1. CONFIGURAÇÃO DO SUPABASE E ESTADOS GLOBAIS
// =========================================================================
const SUPABASE_URL = "https://kadowettowccespuieyl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImthZG93ZXR0b3djY2VzcHVpZXlsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc3NTc0NzYsImV4cCI6MjEwMzMzMzQ3Nn0.0gzxoaEZuorI1tZtUhJpyzWK48ENZP7LJZrqcXIlDQ0";

const db = (window.supabase && typeof window.supabase.createClient === 'function')
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const ADMIN_EMAIL = "admin@arvo.tec.br";
const FIN_ADMIN_EMAIL = "admfin@arvo.tec.br";
const DEV_ADMIN_EMAIL = "desv@arvo.tec.br";
const DAYANE_ADMIN_EMAIL = "dayane@arvo.tec.br";

// Lista com privilégios de Admin Master (gerenciamento total) Alterações
const ADMINS_MASTERS = [
  ADMIN_EMAIL.toLowerCase(),
  DEV_ADMIN_EMAIL.toLowerCase(),
  DAYANE_ADMIN_EMAIL.toLowerCase()
];

// Lista com privilégios de Gestão/Painel
const GESTORES_EMAILS = [
  ADMIN_EMAIL.toLowerCase(),
  FIN_ADMIN_EMAIL.toLowerCase(),
  DEV_ADMIN_EMAIL.toLowerCase(),
  DAYANE_ADMIN_EMAIL.toLowerCase()
];

const validarNumeroCNH = (cnh) => {
  if (!cnh) return false;
  const limpo = String(cnh).replace(/\D/g, '');
  return /^\d{11}$/.test(limpo) && !/^(\d)\1{10}$/.test(limpo);
};

let usuarios = [];
let veiculos = [];
let rotas = [];
let abastecimentos = [];
let auditorias = [];
let listaModelosReferencia = [];
let currentUserIndex = 0;

// Variáveis de contingência/telemetria para evitar ReferenceError
let acumuladorTempoMovimentoSegundos = 0;
let acumuladorTempoParadoSegundos = 0;

function obterNomeMotoristaFormatado(identificador) {
  if (!identificador) return 'Condutor';
  const idLimpo = String(identificador).toLowerCase().trim();
  if (Array.isArray(usuarios) && usuarios.length > 0) {
    const u = usuarios.find(user =>
      (user.email || '').toLowerCase().trim() === idLimpo ||
      String(user.id).trim() === idLimpo
    );
    if (u && u.nome && u.nome.trim() !== '') return u.nome.trim();
  }
  const base = idLimpo.includes('@') ? idLimpo.split('@')[0] : idLimpo;
  return base
    .replace(/[._-]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map(p => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function formatarTempoSegundos(totalSegundos) {
  if (!totalSegundos || isNaN(totalSegundos) || Number(totalSegundos) <= 0) return '0h 00m';
  const seg = Math.round(Number(totalSegundos));
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

// =========================================================================
// 2. CONTROLE DE SESSÃO, PERMISSÕES E LOGOUT
// =========================================================================
function verificarSessaoUsuario() {
  const sessaoRaw = localStorage.getItem('arvo_usuario_logado') || localStorage.getItem('arvo_mobile_user');
  if (!sessaoRaw) {
    window.location.href = "login.html";
    return null;
  }
  try {
    return JSON.parse(sessaoRaw);
  } catch (e) {
    return { email: sessaoRaw };
  }
}

function fazerLogout() {
  const confirmacao = confirm("Tem certeza que deseja encerrar a sessão?");
  if (confirmacao) {
    localStorage.removeItem('arvo_usuario_logado');
    localStorage.removeItem('arvo_mobile_user');
    window.location.href = "login.html";
  }
}

function ehAdminMaster() {
  const sessao = verificarSessaoUsuario();
  const email = (sessao?.email || '').toLowerCase().trim();
  return ADMINS_MASTERS.includes(email);
}

function ehGestorOuAdmin() {
  const sessao = verificarSessaoUsuario();
  const email = (sessao?.email || '').toLowerCase().trim();
  return GESTORES_EMAILS.includes(email);
}

function aplicarPermissoesUsuario() {
  const sessao = verificarSessaoUsuario();
  if (!sessao) return;

  const btnGestao = document.getElementById('btn-mod-gestao');
  const podeVerGestao = ehGestorOuAdmin();
  const podeEditarCadastros = ehAdminMaster();

  if (btnGestao) {
    if (podeVerGestao) {
      btnGestao.classList.remove('hidden');
    } else {
      btnGestao.classList.add('hidden');
      const modGestao = document.getElementById('module-gestao');
      if (modGestao && !modGestao.classList.contains('hidden')) {
        setModule('operacao');
      }
    }
  }

  const subtabCadVeiculos = document.getElementById('subtab-cad-veiculos');
  const subtabCadUsuarios = document.getElementById('subtab-cad-usuarios');
  const viewCadVeiculos = document.getElementById('view-cad-veiculos');
  const viewCadUsuarios = document.getElementById('view-cad-usuarios');

  if (!podeEditarCadastros) {
    if (subtabCadVeiculos) subtabCadVeiculos.classList.add('hidden');
    if (subtabCadUsuarios) subtabCadUsuarios.classList.add('hidden');

    if (viewCadVeiculos && !viewCadVeiculos.classList.contains('hidden')) setSubTab('gestao', 'dashboard');
    if (viewCadUsuarios && !viewCadUsuarios.classList.contains('hidden')) setSubTab('gestao', 'dashboard');

    document.querySelectorAll('.btn-admin-only').forEach(btn => {
      btn.style.display = 'none';
    });
  } else {
    if (subtabCadVeiculos) subtabCadVeiculos.classList.remove('hidden');
    if (subtabCadUsuarios) subtabCadUsuarios.classList.remove('hidden');
    document.querySelectorAll('.btn-admin-only').forEach(btn => {
      btn.style.display = '';
    });
  }
}

function atualizarUsuarioNoCabecalho() {
  if (usuarios.length === 0) return;
  const u = usuarios[currentUserIndex] || usuarios[0];
  if (!u) return;

  const display = document.getElementById('topUserDisplay') || document.getElementById('header-user-nome');
  const cnh = document.getElementById('topUserCnh') || document.getElementById('header-user-cnh');
  const inputUsuario = document.getElementById('form-inicio-Usuario');

  if (display) display.innerText = `${u.nome} (${u.email})`;
  if (cnh) cnh.innerText = `CNH: ${u.cnh || 'Pendente'}`;
  if (inputUsuario) inputUsuario.value = `${u.nome} <${u.email}>`;
}

function mostrarPopupCustom(tipo, titulo, mensagem, onClose = null) {
  const modalId = `app-modal-${Date.now()}`;

  const temas = {
    sucesso: { icon: 'ph-check-circle', bg: '#dcfce7', text: '#15803d', btn: '#15803d' },
    erro: { icon: 'ph-x-circle', bg: '#ffe4e6', text: '#e11d48', btn: '#e11d48' },
    aviso: { icon: 'ph-warning', bg: '#fef3c7', text: '#d97706', btn: '#d97706' },
    info: { icon: 'ph-info', bg: '#e0f2fe', text: '#0284c7', btn: '#0284c7' }
  };

  const config = temas[tipo] || temas.aviso;

  const backdrop = document.createElement('div');
  backdrop.id = modalId;
  backdrop.style.cssText = `
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    background-color: rgba(15, 23, 42, 0.75) !important;
    backdrop-filter: blur(4px) !important;
    -webkit-backdrop-filter: blur(4px) !important;
    z-index: 999999 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 1rem !important;
    box-sizing: border-box !important;
  `;

  backdrop.innerHTML = `
    <div style="
      background-color: #ffffff !important;
      border-radius: 1.5rem !important;
      width: 100% !important;
      max-width: 24rem !important;
      padding: 1.5rem !important;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35) !important;
      border: 1px solid #f1f5f9 !important;
      text-align: center !important;
      display: flex !important;
      flex-direction: column !important;
      align-items: center !important;
      gap: 1rem !important;
      box-sizing: border-box !important;
      font-family: inherit !important;
    ">
      <div style="
        width: 3.5rem !important;
        height: 3.5rem !important;
        border-radius: 1rem !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        font-size: 1.75rem !important;
        background-color: ${config.bg} !important;
        color: ${config.text} !important;
      ">
        <i class="ph-bold ${config.icon}"></i>
      </div>

      <div style="width: 100% !important;">
        <h3 style="font-size: 1.05rem !important; font-weight: 900 !important; color: #0f172a !important; margin: 0 0 0.5rem 0 !important; line-height: 1.2 !important;">
          ${titulo}
        </h3>
        <p style="font-size: 0.8125rem !important; color: #475569 !important; margin: 0 !important; line-height: 1.45 !important; word-break: break-word !important;">
          ${mensagem}
        </p>
      </div>

      <button type="button" id="${modalId}-btn" style="
        width: 100% !important;
        padding: 0.75rem 1rem !important;
        border-radius: 0.75rem !important;
        font-weight: 700 !important;
        font-size: 0.8125rem !important;
        border: none !important;
        cursor: pointer !important;
        color: #ffffff !important;
        background-color: ${config.btn} !important;
        transition: opacity 0.2s ease !important;
      ">
        Entendido
      </button>
    </div>
  `;

  document.body.appendChild(backdrop);

  const fechar = () => {
    backdrop.remove();
    if (typeof onClose === 'function') onClose();
  };

  document.getElementById(`${modalId}-btn`).onclick = fechar;
  backdrop.onclick = (e) => {
    if (e.target === backdrop) fechar();
  };
}

window.alert = function (mensagem) {
  const texto = String(mensagem || '');
  let tipo = 'aviso';
  let titulo = 'Atenção';

  const t = texto.toLowerCase();
  if (t.includes('sucesso') || t.includes('confirmad') || t.includes('salvo')) {
    tipo = 'sucesso';
    titulo = 'Sucesso!';
  } else if (t.includes('erro') || t.includes('falha') || t.includes('inválid') || t.includes('restr')) {
    tipo = 'erro';
    titulo = 'Atenção!';
  }

  mostrarPopupCustom(tipo, titulo, texto);
};

// =========================================================================
// 2.1 COORDENADAS BASE DE LOCALIZAÇÃO ESCRITÓRIOS
// =========================================================================
const COORDENADAS_BASES = {
  "BASE CENTRAL ALEGRE": { lat: -20.762191, lng: -41.531811 },
  "ALEGRE": { lat: -20.761921, lng: -41.533884 },
  "GUAÇUÍ": { lat: -20.770687, lng: -41.674244 },
  "CASTELO": { lat: -20.606867, lng: -41.204096 },
  "MUNIZ FREIRE": { lat: -20.463385, lng: -41.413571 },
  "LOCADORA CACHOEIRO": { lat: -20.858238, lng: -41.120567 },
  "LOCADORA CASTELO": { lat: -20.602361, lng: -41.212152 }
};

async function obterCoordenadasPartida(origemTexto) {
  if (navigator.geolocation) {
    try {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 4000
        });
      });
      return {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        tipo: 'GPS_REAL'
      };
    } catch (e) {
      console.warn("GPS do aparelho indisponível, recorrendo à base fixa:", e.message);
    }
  }

  const chave = (origemTexto || '').trim().toUpperCase();
  if (COORDENADAS_BASES[chave]) {
    return { ...COORDENADAS_BASES[chave], tipo: 'BASE_FIXA' };
  }

  return null;
}

// =========================================================================
// 3. NAVEGAÇÃO ENTRE MÓDULOS E SUB-ABAS
// =========================================================================
function setModule(mod) {
  if (mod === 'gestao' && !ehGestorOuAdmin()) {
    alert("Acesso restrito: Apenas a administração tem permissão para acessar o Painel de Gestão.");
    return;
  }

  const modOperacao = document.getElementById('module-operacao');
  const modGestao = document.getElementById('module-gestao');
  const subnavOperacao = document.getElementById('subnav-operacao');
  const subnavGestao = document.getElementById('subnav-gestao');
  const btnModOperacao = document.getElementById('btn-mod-operacao');
  const btnModGestao = document.getElementById('btn-mod-gestao');

  if (mod === 'operacao') {
    if (modOperacao) modOperacao.classList.remove('hidden');
    if (modGestao) modGestao.classList.add('hidden');
    if (subnavOperacao) subnavOperacao.classList.remove('hidden');
    if (subnavGestao) subnavGestao.classList.add('hidden');

    if (btnModOperacao) btnModOperacao.className = "btn-module-nav module-nav-active";
    if (btnModGestao) btnModGestao.className = "btn-module-nav module-nav-inactive";
    setSubTab('operacao', 'saida');
  } else {
    if (modOperacao) modOperacao.classList.add('hidden');
    if (modGestao) modGestao.classList.remove('hidden');
    if (subnavOperacao) subnavOperacao.classList.add('hidden');
    if (subnavGestao) subnavGestao.classList.remove('hidden');

    if (btnModGestao) btnModGestao.className = "btn-module-nav module-nav-active";
    if (btnModOperacao) btnModOperacao.className = "btn-module-nav module-nav-inactive";
    setSubTab('gestao', 'dashboard');
  }
}

function setSubTab(moduleName, tab) {
  if (moduleName === 'operacao') {
    const abasOperacao = ['saida', 'retorno', 'minhas-rotas'];

    abasOperacao.forEach(t => {
      const view = document.getElementById(`view-${t}`) || document.getElementById(`tab-${t}`);
      if (view) {
        view.classList.add('hidden');
        view.style.display = 'none';
      }
    });

    const activeView = document.getElementById(`view-${tab}`) || document.getElementById(`tab-${tab}`);
    if (activeView) {
      activeView.classList.remove('hidden');
      activeView.style.display = 'block';
    }

    const btnSaida = document.getElementById('subtab-saida');
    const btnRetorno = document.getElementById('subtab-retorno');
    const btnRotas = document.getElementById('subtab-minhas-rotas');

    if (btnSaida) {
      btnSaida.className = "flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs sm:text-sm transition-all active:scale-95 whitespace-nowrap " +
        (tab === 'saida' ? "bg-[#1E5E3A] text-white shadow-md" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50");
    }
    if (btnRetorno) {
      btnRetorno.className = "flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs sm:text-sm transition-all active:scale-95 whitespace-nowrap " +
        (tab === 'retorno' ? "bg-[#FFFBEB] border-2 border-[#FDE68A] text-[#B45309] shadow-sm" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50");
    }
    if (btnRotas) {
      btnRotas.className = "flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs sm:text-sm transition-all active:scale-95 whitespace-nowrap " +
        (tab === 'minhas-rotas' ? "bg-[#1E5E3A] text-white shadow-md" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50");
    }

    if (tab === 'minhas-rotas' && typeof renderHistorico === 'function') renderHistorico();
    if (tab === 'retorno') {
      if (typeof renderSelectRotasFim === 'function') renderSelectRotasFim();
      if (typeof renderPreviewCardRetorno === 'function') renderPreviewCardRetorno();
    }
    if (tab === 'saida') {
      if (typeof renderSelectVeiculosInicio === 'function') renderSelectVeiculosInicio();
      if (typeof renderPreviewCardSaida === 'function') renderPreviewCardSaida();
    }

  } else {
    if ((tab === 'cad-veiculos' || tab === 'cad-usuarios') && typeof ehAdminMaster === 'function' && !ehAdminMaster()) {
      alert("Acesso restrito: Usuário sem permissão para gerenciar cadastros.");
      tab = 'dashboard';
    }

    const abasGestao = ['dashboard', 'cad-veiculos', 'cad-usuarios', 'manutencao'];
    const classeInativo = "flex items-center gap-2 px-4 py-2.5 rounded-2xl font-black text-xs sm:text-sm bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all active:scale-95 cursor-pointer whitespace-nowrap";
    const classeAtivo = "flex items-center gap-2 px-4 py-2.5 rounded-2xl font-black text-xs sm:text-sm bg-[#1E5E3A] text-white shadow-md transition-all active:scale-95 cursor-pointer whitespace-nowrap";

    abasGestao.forEach(t => {
      const view = document.getElementById(`view-${t}`);
      const btn = document.getElementById(`subtab-${t}`);
      if (view) {
        view.classList.add('hidden');
        view.style.display = 'none';
      }
      if (btn) {
        btn.className = classeInativo;
        const icon = btn.querySelector('i');
        if (icon) {
          icon.classList.remove('text-yellow-300');
          icon.classList.add('text-[#1E5E3A]');
        }
      }
    });

    const activeView = document.getElementById(`view-${tab}`);
    const activeBtn = document.getElementById(`subtab-${tab}`);

    if (activeView) {
      activeView.classList.remove('hidden');
      activeView.style.display = 'block';
    }
    if (activeBtn) {
      activeBtn.className = classeAtivo;
      const icon = activeBtn.querySelector('i');
      if (icon) {
        icon.classList.remove('text-[#1E5E3A]');
        icon.classList.add('text-yellow-300');
      }
    }

    if (tab === 'manutencao') {
      if (typeof popularSelectManutencaoAba === 'function') popularSelectManutencaoAba();
      if (typeof carregarHistoricoManutencoes === 'function') carregarHistoricoManutencoes();
    } else if (tab === 'dashboard') {
      if (typeof renderFleetGrid === 'function') renderFleetGrid();
      if (typeof renderDashboardKPIs === 'function') renderDashboardKPIs();
      if (typeof renderRankingEcoDriving === 'function') renderRankingEcoDriving();
    } else if (tab === 'cad-veiculos') {
      if (typeof renderTabelaVeiculosCad === 'function') renderTabelaVeiculosCad();
    } else if (tab === 'cad-usuarios') {
      if (typeof renderTabelaUsuariosCad === 'function') renderTabelaUsuariosCad();
    }
  }
}

function popularSelectManutencaoAba() {
  const sel = document.getElementById('manut-aba-veiculo');
  if (!sel) return;

  sel.innerHTML = '<option value="">Selecione o veículo...</option>';
  const veiculosAtivos = (veiculos || []).filter(v => (v.status || '').trim() !== 'Fora de Uso');

  if (veiculosAtivos.length === 0) {
    sel.innerHTML = '<option value="">Nenhum veículo ativo encontrado</option>';
    return;
  }

  veiculosAtivos.forEach(v => {
    const identificador = v.placa || v.nome_frota || v.id;
    const nome = v.nome_frota || v.identificador || v.id;
    const placa = v.placa ? `[${v.placa}]` : '';
    const marca = v.marca ? `- ${v.marca}` : '';
    const statusTag = v.status ? `(${v.status})` : '';

    sel.innerHTML += `<option value="${identificador}">${nome} ${marca} ${placa} ${statusTag}</option>`;
  });
}

function atualizarKmManutencaoAba() {
  const selValor = document.getElementById('manut-aba-veiculo')?.value;
  const inputKm = document.getElementById('manut-aba-km');
  if (!inputKm || !selValor) return;

  const v = (veiculos || []).find(item =>
    String(item.placa) === String(selValor) ||
    String(item.nome_frota) === String(selValor) ||
    String(item.uuid_veiculos) === String(selValor) ||
    String(item.id) === String(selValor)
  );

  if (v) {
    inputKm.value = v.km_atual || 0;
  }
}

// =========================================================================
// 4. CARREGAMENTO GERAL DE DADOS (SUPABASE)
// =========================================================================
async function carregarTodosDadosDoBanco() {
  const usuarioSessao = verificarSessaoUsuario();
  if (!usuarioSessao) return;

  try {
    const [resV, resU, resR, resA, resAud, resRef] = await Promise.all([
      db.from('veiculos').select('*'),
      db.from('usuarios').select('*').order('nome'),
      db.from('rotas').select('*').order('created_at', { ascending: false }),
      db.from('abastecimentos').select('*').order('data_hora', { ascending: false }),
      db.from('auditoria_alertas').select('*').order('data_hora', { ascending: false }),
      db.from('modelos_referencia').select('*')
    ]);

    veiculos = resV.data || [];
    usuarios = resU.data || [];
    rotas = resR.data || [];
    abastecimentos = resA.data || [];
    auditorias = resAud.data || [];
    listaModelosReferencia = resRef.data || [];

    const userIndex = usuarios.findIndex(u => (u.email || '').toLowerCase() === (usuarioSessao.email || '').toLowerCase());
    if (userIndex !== -1) currentUserIndex = userIndex;

    atualizarUsuarioNoCabecalho();
    aplicarPermissoesUsuario();
    renderAll();
  } catch (error) {
    console.error("Erro ao carregar dados do Supabase:", error);
  }
}

// =========================================================================
// 5. OPERAÇÕES DE ROTAS (CHECK-OUT E CHECK-IN)
// =========================================================================
function toggleOutroOrigem(valor) {
  const inputTexto = document.getElementById('form-inicio-origem-texto');
  if (inputTexto) {
    if (valor === 'OUTRO') {
      inputTexto.classList.remove('hidden');
      inputTexto.required = true;
      inputTexto.focus();
    } else {
      inputTexto.classList.add('hidden');
      inputTexto.required = false;
      inputTexto.value = '';
    }
  }
}

function toggleOutroDestino(valor) {
  const inputTexto = document.getElementById('form-fim-destino-texto');
  if (inputTexto) {
    if (valor === 'OUTRO') {
      inputTexto.classList.remove('hidden');
      inputTexto.required = true;
      inputTexto.focus();
    } else {
      inputTexto.classList.add('hidden');
      inputTexto.required = false;
      inputTexto.value = '';
    }
  }
}

function obterMediaConsumoEsperada(veiculo, tipoCombustivel, listaAbastecimentos = [], listaModelosRef = []) {
  const placa = (veiculo?.placa || '').trim().toUpperCase();
  const vId = veiculo?.id ? String(veiculo.id).trim().toUpperCase() : null;
  const uuid = veiculo?.uuid_veiculos ? String(veiculo.uuid_veiculos).trim() : null;
  const nomeFrota = (veiculo?.nome_frota || '').trim().toUpperCase();

  // 1. Filtrar histórico do carro
  const abastsCarro = (listaAbastecimentos || [])
    .filter(a => {
      const aPlaca = (a.placa || '').trim().toUpperCase();
      const aVeicId = (a.veiculo_id ? String(a.veiculo_id) : '').trim().toUpperCase();
      const bateu = (placa && (aPlaca === placa || aVeicId === placa)) ||
        (vId && aVeicId === vId) ||
        (uuid && String(a.uuid_veiculos) === uuid) ||
        (nomeFrota && aVeicId === nomeFrota);
      return bateu && Number(a.km_atual) > 0 && Number(a.quantidade_litros) > 0;
    })
    .sort((a, b) => new Date(b.data_hora) - new Date(a.data_hora));

  const combAtual = (tipoCombustivel || abastsCarro[0]?.tipo_combustivel || 'Gasolina Comum').trim().toUpperCase();
  const ehEtanol = combAtual.includes('ETANOL') || combAtual.includes('ÁLCOOL');

  // 2. Média Nominal de Fábrica (tabela modelos_referencia ou cadastro do carro)
  let mediaFabrica = 0;
  const refId = veiculo?.modelo_referencia_id;
  const ref = (listaModelosRef || []).find(m => String(m.id) === String(refId)) || {};

  const cUrb = Number(ehEtanol ? (ref.consumo_etanol_urbano || veiculo?.consumo_etanol_urbano)
    : (ref.consumo_gasolina_urbano || veiculo?.consumo_gasolina_urbano)) || 0;
  const cRod = Number(ehEtanol ? (ref.consumo_etanol_rodoviario || veiculo?.consumo_etanol_rodoviario)
    : (ref.consumo_gasolina_rodoviario || veiculo?.consumo_gasolina_rodoviario)) || 0;

  if (cUrb > 0 && cRod > 0) {
    mediaFabrica = (cUrb + cRod) / 2;
  } else {
    const cMin = Number(veiculo?.consumo_min || 10);
    const cMax = Number(veiculo?.consumo_max || 14);
    mediaFabrica = (cMin + cMax) / 2;
    if (ehEtanol) mediaFabrica *= 0.7;
  }

  // 3. Média Real apurada por completagem com o MESMO combustível
  const abastsTipo = abastsCarro.filter(a => {
    const c = (a.tipo_combustivel || '').toUpperCase();
    return ehEtanol ? (c.includes('ETANOL') || c.includes('ÁLCOOL')) : c.includes('GASOLINA');
  });

  let mediaRealApurada = null;

  if (abastsTipo.length >= 2) {
    let somaRendimentos = 0;
    let ciclosValidos = 0;
    const maxAmostras = Math.min(3, abastsTipo.length - 1);

    for (let i = 0; i < maxAmostras; i++) {
      const deltaKm = Number(abastsTipo[i].km_atual) - Number(abastsTipo[i + 1].km_atual);
      const litros = Number(abastsTipo[i].quantidade_litros);

      if (deltaKm > 0 && litros > 0) {
        const rendimento = deltaKm / litros;
        if (rendimento >= 3.5 && rendimento <= 30.0) {
          somaRendimentos += rendimento;
          ciclosValidos++;
        }
      }
    }

    if (ciclosValidos > 0) {
      mediaRealApurada = somaRendimentos / ciclosValidos;
    }
  }

  // 4. Fusão Híbrida Ponderada (70% Real Operacional / 30% Ficha Técnica)
  if (mediaRealApurada !== null) {
    const mediaHibrida = (mediaRealApurada * 0.70) + (mediaFabrica * 0.30);
    return Number(mediaHibrida.toFixed(2));
  }

  // Sem histórico consecutivo válido: adota 100% da referência de fábrica
  return Number(mediaFabrica.toFixed(2));
}

async function validarDisponibilidadeReservaCarro(veiculo, emailCondutorLogado) {
  const agora = new Date();
  const agoraTs = agora.getTime();
  const emailAtual = (emailCondutorLogado || '').toLowerCase().trim();
  const nomeCarro = veiculo.nome_frota || veiculo.id;
  const placaCarro = veiculo.placa;

  const { data: reservasCarro, error } = await db
    .from('reservas')
    .select('*')
    .eq('status', 'CONFIRMADA');

  if (error || !reservasCarro) return { permitido: true };

  const reservaAtiva = reservasCarro.find(r => {
    const bateuCarro =
      String(r.veiculo_id).toUpperCase() === String(nomeCarro).toUpperCase() ||
      String(r.veiculo_id).toUpperCase() === String(veiculo.id).toUpperCase() ||
      (placaCarro && String(r.veiculo_id).toUpperCase() === String(placaCarro).toUpperCase()) ||
      (placaCarro && String(r.placa).toUpperCase() === String(placaCarro).toUpperCase());

    if (!bateuCarro) return false;

    const ini = new Date(r.data_inicio).getTime();
    const fim = new Date(r.data_fim).getTime();
    return (agoraTs >= ini && agoraTs <= fim);
  });

  if (!reservaAtiva) {
    return { permitido: true };
  }

  const emailDono = (reservaAtiva.responsavel || '').toLowerCase().trim();
  const ehDonoReserva = (emailDono === emailAtual);

  if (ehDonoReserva) {
    return { permitido: true };
  }

  if (reservaAtiva.liberado_ate) {
    const liberadoAteTs = new Date(reservaAtiva.liberado_ate).getTime();
    if (agoraTs <= liberadoAteTs) {
      return {
        permitido: true,
        aviso: `⚠️ Veículo em reserva de ${typeof obterNomeMotoristaFormatado === 'function' ? obterNomeMotoristaFormatado(reservaAtiva.responsavel) : reservaAtiva.responsavel}, porém liberado temporariamente para uso até o fim do dia.`
      };
    }
  }

  const dataFimFmt = new Date(reservaAtiva.data_fim).toLocaleString('pt-BR');
  return {
    permitido: false,
    mensagem: `⛔ VEÍCULO BLOQUEADO POR RESERVA!\n\n` +
      `O veículo ${nomeCarro} [${placaCarro || 'S/ Placa'}] está reservado para:\n` +
      `👤 Titular: ${typeof obterNomeMotoristaFormatado === 'function' ? obterNomeMotoristaFormatado(reservaAtiva.responsavel) : reservaAtiva.responsavel}\n` +
      `🎯 Modalidade: ${reservaAtiva.tipo_reserva || 'Reserva'} (${reservaAtiva.finalidade})\n` +
      `📅 Vigência até: ${dataFimFmt}\n\n` +
      `O titular não realizou a liberação temporária deste veículo para hoje.`
  };
}

async function handleInicioRota(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const btn = document.getElementById('btn-m-confirmar-inicio') || document.getElementById('btn-submit-inicio');
  const veiculoId = document.getElementById('form-inicio-veiculo')?.value;

  if (btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.innerHTML = `<i class="ph-bold ph-spinner animate-spin text-base"></i> Abrindo rota...`;
  }

  const resetarBotao = () => {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="ph-bold ph-check-circle text-lg"></i> Iniciar Rota`;
    }
  };

  if (!veiculoId) {
    alert("Por favor, selecione um veículo.");
    resetarBotao();
    return;
  }

  const veiculo = (veiculos || []).find(v =>
    String(v.id) === String(veiculoId) ||
    String(v.uuid_veiculos) === String(veiculoId) ||
    String(v.nome_frota) === String(veiculoId) ||
    String(v.placa) === String(veiculoId)
  );

  if (!veiculo) {
    alert("Veículo não encontrado.");
    resetarBotao();
    return;
  }

  const rawSessao = localStorage.getItem('arvo_usuario_logado') || localStorage.getItem('arvo_mobile_user');
  let sessao;
  try { sessao = JSON.parse(rawSessao); } catch { sessao = { email: rawSessao }; }
  const emailAtual = (sessao?.email || '').toLowerCase().trim();

  const rotaAbertaExistente = (rotas || []).find(r =>
    r.status === 'Em Uso' && (r.responsavel || '').toLowerCase().trim() === emailAtual
  );

  if (rotaAbertaExistente) {
    alert(`⚠️ Você já possui a rota #${rotaAbertaExistente.id} em andamento (${rotaAbertaExistente.veiculo_id || 'Veículo'}). Finalize-a antes de iniciar uma nova.`);
    resetarBotao();
    return;
  }

  const checagem = await validarDisponibilidadeReservaCarro(veiculo, emailAtual);
  if (!checagem.permitido) {
    alert(checagem.mensagem);
    resetarBotao();
    return;
  }
  if (checagem.aviso) {
    console.log(checagem.aviso);
  }

  const selectOrigem = document.getElementById('form-inicio-origem')?.value;
  const textoOrigem = document.getElementById('form-inicio-origem-texto')?.value?.trim().toUpperCase() || '';
  const origemFinal = selectOrigem === 'OUTRO' ? textoOrigem : selectOrigem;

  if (!origemFinal) {
    alert("Por favor, selecione ou digite a origem da saída.");
    resetarBotao();
    return;
  }

  const isExterno = (veiculo.tipo_frota || '').toUpperCase() === 'EXTERNO';
  const kmInformadoInput = document.getElementById('form-inicio-km')?.value;
  const kmInicial = isExterno ? Number(kmInformadoInput || 0) : Number(veiculo.km_atual || 0);

  if (isNaN(kmInicial) || kmInicial < 0) {
    alert("KM Inicial inválido.");
    resetarBotao();
    return;
  }

  if (btn) {
    btn.innerHTML = `<i class="ph-bold ph-spinner animate-spin text-lg"></i> Gravando...`;
  }

  const dataSaidaAtual = new Date().toISOString();
  const coordsOrigem = (typeof obterCoordenadasPartida === 'function')
    ? await obterCoordenadasPartida(origemFinal)
    : [];

  const finalidadeSelecionada = document.getElementById('form-inicio-finalidade')?.value || 'DEMANDAS INTERNAS';

  const novaRota = {
    veiculo_id: veiculo.nome_frota || veiculo.id,
    uuid_veiculos: veiculo.uuid_veiculos || null,
    placa: veiculo.placa || null,
    responsavel: emailAtual,
    origem: origemFinal,
    finalidade: finalidadeSelecionada,
    km_saida: kmInicial,
    data_saida: dataSaidaAtual,
    status: 'Em Uso',
    coordenadas: coordsOrigem
  };

  try {
    const { data: rotaInserida, error: errInsert } = await db.from('rotas').insert([novaRota]).select('id');
    if (errInsert) throw errInsert;

    const rotaIdCriada = (rotaInserida && rotaInserida[0]) ? rotaInserida[0].id : null;

    const payloadUpdateVeiculo = { status: 'Em Uso' };
    if (isExterno) payloadUpdateVeiculo.km_atual = kmInicial;

    let veiculoAtualizado = false;
    if (veiculo.uuid_veiculos) {
      const { error: errU } = await db.from('veiculos').update(payloadUpdateVeiculo).eq('uuid_veiculos', veiculo.uuid_veiculos);
      if (!errU) veiculoAtualizado = true;
    }
    if (!veiculoAtualizado && veiculo.placa) {
      const { error: errP } = await db.from('veiculos').update(payloadUpdateVeiculo).eq('placa', veiculo.placa);
      if (!errP) veiculoAtualizado = true;
    }
    if (!veiculoAtualizado && veiculo.id) {
      await db.from('veiculos').update(payloadUpdateVeiculo).eq('id', veiculo.id);
    }

    e.target.reset();
    if (typeof toggleOutroOrigem === 'function') toggleOutroOrigem('');

    alert(`✅ Rota ${rotaIdCriada ? '#' + rotaIdCriada : ''} iniciada com sucesso!`);
    await carregarTodosDadosDoBanco();
    setSubTab('operacao', 'retorno');
  } catch (err) {
    console.error("Erro ao iniciar rota no banco:", err);
    alert("Erro ao gravar rota no Supabase: " + (err.message || JSON.stringify(err)));
  } finally {
    resetarBotao();
  }
}

async function handleFimRota(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const btn = document.getElementById('btn-submit-fim');
  const rotaId = document.getElementById('form-fim-rota-select')?.value;
  const kmFinalInput = document.getElementById('form-fim-km')?.value;
  const kmFinal = Number(kmFinalInput);

  const selectDestino = document.getElementById('form-fim-destino')?.value;
  const textoDestino = document.getElementById('form-fim-destino-texto')?.value?.trim().toUpperCase() || '';
  const destinoFinal = selectDestino === 'OUTRO' ? textoDestino : selectDestino;

  if (!destinoFinal) {
    alert("Por favor, selecione ou digite o local de devolução.");
    return;
  }

  const rota = (rotas || []).find(r => String(r.id) === String(rotaId));
  if (!rota) {
    alert("Erro: Rota ativa não encontrada na lista.");
    return;
  }

  const rawSessao = localStorage.getItem('arvo_usuario_logado') || localStorage.getItem('arvo_mobile_user');
  let sessao;
  try { sessao = JSON.parse(rawSessao); } catch { sessao = { email: rawSessao }; }
  const emailLogado = (sessao?.email || '').toLowerCase().trim();
  const responsavelRota = (rota.responsavel || '').toLowerCase().trim();
  const podeFinalizar = (typeof ehGestorOuAdmin === 'function' && ehGestorOuAdmin()) || (emailLogado === responsavelRota);

  if (!podeFinalizar) {
    alert(`⛔ Permissão Negada: Apenas o condutor responsável (${rota.responsavel}) ou os administradores podem encerrar esta rota.`);
    return;
  }

  const kmSaidaNum = Number(rota.km_saida || 0);
  if (isNaN(kmFinal) || kmFinal < kmSaidaNum) {
    alert(`Erro: O KM Final (${kmFinal}) não pode ser inferior ao KM de Saída (${kmSaidaNum})!`);
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="ph-bold ph-spinner animate-spin text-lg"></i> Gravando...`;
  }

  const veiculo = (veiculos || []).find(v =>
    (rota.uuid_veiculos && String(v.uuid_veiculos) === String(rota.uuid_veiculos)) ||
    (rota.placa && String(v.placa).toUpperCase() === String(rota.placa).toUpperCase()) ||
    String(v.id) === String(rota.veiculo_id) ||
    String(v.nome_frota) === String(rota.veiculo_id) ||
    String(v.uuid_veiculos) === String(rota.veiculo_id) ||
    String(v.placa).toUpperCase() === String(rota.veiculo_id).toUpperCase()
  ) || {};

  const placaAlvo = rota.placa || veiculo.placa || null;
  const situacao = document.querySelector('input[name="situacao_carro"]:checked')?.value || 'SEM';
  const anomaliaTexto = situacao === 'COM' ? (document.getElementById('form-fim-anomalia')?.value?.trim() || '') : '';
  const deltaKm = Math.max(0, kmFinal - kmSaidaNum);

  let histAbast = (typeof abastecimentos !== 'undefined' && Array.isArray(abastecimentos)) ? abastecimentos : [];
  let medConsumo = 12.3;
  try {
    if (typeof obterMediaConsumoEsperada === 'function') {
      medConsumo = obterMediaConsumoEsperada(veiculo, null, histAbast);
    } else {
      medConsumo = (Number(veiculo.consumo_min || 10) + Number(veiculo.consumo_max || 14)) / 2 || 12.3;
    }
  } catch (e) {
    medConsumo = 12.3;
  }
  if (!medConsumo || isNaN(medConsumo) || medConsumo <= 0) medConsumo = 12.3;

  const litrosConsumidos = deltaKm > 0 ? Number((deltaKm / medConsumo).toFixed(2)) : 0;
  const capacidadeTanque = Number(veiculo.tanque || 47);

  let tanqueAnterior = (veiculo.tanque_virtual !== null && veiculo.tanque_virtual !== undefined)
    ? Number(veiculo.tanque_virtual)
    : capacidadeTanque;

  try {
    let qCheckTanque = db.from('veiculos').select('tanque_virtual, tanque');
    if (veiculo.id) qCheckTanque = qCheckTanque.eq('id', veiculo.id);
    else if (placaAlvo) qCheckTanque = qCheckTanque.eq('placa', placaAlvo);
    const { data: vBanco } = await qCheckTanque.maybeSingle();
    if (vBanco && vBanco.tanque_virtual !== null && vBanco.tanque_virtual !== undefined) {
      tanqueAnterior = Number(vBanco.tanque_virtual);
    }
  } catch (errCheck) {
    console.warn("Utilizando tanque em cache de memória:", errCheck);
  }

  const novoTanqueVirtual = Number(Math.max(0, tanqueAnterior - litrosConsumidos).toFixed(2));
  const dataHoraRetornoAtual = new Date().toISOString();

  // Tratamento seguro dos tempos de telemetria sem ReferenceError
  const tempoMovCache = typeof acumuladorTempoMovimentoSegundos !== 'undefined' ? acumuladorTempoMovimentoSegundos : 0;
  const tempoParCache = typeof acumuladorTempoParadoSegundos !== 'undefined' ? acumuladorTempoParadoSegundos : 0;
  let segMov = Number(tempoMovCache || localStorage.getItem(`arvo_tempo_mov_${rota.id}`) || 0);
  let segPar = Number(tempoParCache || localStorage.getItem(`arvo_tempo_par_${rota.id}`) || 0);

  let duracaoTotalSeg = 0;
  if (rota.data_saida) {
    duracaoTotalSeg = Math.max(0, Math.floor((new Date(dataHoraRetornoAtual).getTime() - new Date(rota.data_saida).getTime()) / 1000));
  }

  if (segMov === 0 && segPar === 0 && duracaoTotalSeg > 0) {
    if (deltaKm > 0) {
      const tempoEstimadoMov = Math.round(deltaKm * 80);
      segMov = Math.min(duracaoTotalSeg, tempoEstimadoMov);
      segPar = Math.max(0, duracaoTotalSeg - segMov);
    } else {
      segPar = duracaoTotalSeg;
    }
  }

  const mediaEsperada = medConsumo;
  const mediaRealRota = (deltaKm > 0 && litrosConsumidos > 0) ? Number((deltaKm / litrosConsumidos).toFixed(2)) : mediaEsperada;
  const scoreEco = Number(Math.min(100, Math.max(20, Math.round((mediaRealRota / mediaEsperada) * 100))));

  const isUUID = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(str || ''));

  try {
    // 1. Atualiza a tabela de rotas com proteção de tipo
    const { error: erroRota } = await db.from('rotas').update({
      km_retorno: kmFinal,
      km_total: deltaKm,
      consumo_litros: litrosConsumidos,
      destino: destinoFinal,
      status: 'Concluida',
      anomalia: anomaliaTexto,
      data_retorno: dataHoraRetornoAtual,
      tempo_movimento_segundos: segMov,
      tempo_parado_segundos: segPar,
      media_real_apurada: mediaRealRota,
      media_esperada_rota: mediaEsperada,
      score_eco: scoreEco
    }).eq('id', rota.id);

    if (erroRota) throw erroRota;

    // 2. Atualiza o veículo
    const payloadVeiculo = {
      km_atual: kmFinal,
      status: 'Disponivel',
      tanque_virtual: novoTanqueVirtual
    };
    if (anomaliaTexto || veiculo.anomalias) {
      payloadVeiculo.anomalias = anomaliaTexto || veiculo.anomalias;
    }

    let veiculoAtualizado = false;
    if (veiculo.uuid_veiculos && isUUID(veiculo.uuid_veiculos)) {
      const { error: errU } = await db.from('veiculos').update(payloadVeiculo).eq('uuid_veiculos', veiculo.uuid_veiculos);
      if (!errU) veiculoAtualizado = true;
    }
    if (!veiculoAtualizado && (veiculo.id && isUUID(veiculo.id))) {
      const { error: errId } = await db.from('veiculos').update(payloadVeiculo).eq('id', veiculo.id);
      if (!errId) veiculoAtualizado = true;
    }
    if (!veiculoAtualizado && placaAlvo) {
      const { error: errP } = await db.from('veiculos').update(payloadVeiculo).eq('placa', placaAlvo);
      if (!errP) veiculoAtualizado = true;
    }
    if (!veiculoAtualizado && veiculo.id) {
      await db.from('veiculos').update(payloadVeiculo).eq('id', veiculo.id);
    }

    // 3. Atualização de Reservas e Liberação Temporária Diária
    try {
      const querLiberarRestoDoDia = document.getElementById('check-liberar-carro-hoje')?.checked || false;
      const agoraData = new Date();
      const fimDoDiaHoje = new Date(
        agoraData.getFullYear(),
        agoraData.getMonth(),
        agoraData.getDate(),
        23, 59, 59, 999
      ).toISOString();

      const { data: reservasMotorista } = await db.from('reservas')
        .select('*')
        .eq('responsavel', rota.responsavel)
        .eq('status', 'CONFIRMADA')
        .lte('data_inicio', dataHoraRetornoAtual)
        .gt('data_fim', dataHoraRetornoAtual);

      if (reservasMotorista && reservasMotorista.length > 0) {
        for (const resv of reservasMotorista) {
          const isLongoPrazo = ['SEMANAL', 'MENSAL', 'DIAS'].includes((resv.tipo_reserva || '').toUpperCase());
          const fimReserva = new Date(resv.data_fim).getTime();
          const fimHojeTs = new Date(fimDoDiaHoje).getTime();

          if (isLongoPrazo && fimReserva > fimHojeTs) {
            if (querLiberarRestoDoDia) {
              await db.from('reservas').update({
                liberado_ate: fimDoDiaHoje,
                liberado_por: rota.responsavel,
                updated_at: dataHoraRetornoAtual
              }).eq('id', resv.id);
            }
          } else {
            await db.from('reservas').update({
              status: 'CONCLUIDA',
              updated_at: dataHoraRetornoAtual,
              updated_by: (sessao?.email || rota.responsavel).toLowerCase().trim()
            }).eq('id', resv.id);
          }
        }
      } else {
        const limiteToleranciaFim = new Date(Date.now() - (4 * 60 * 60 * 1000)).toISOString();
        const placaReserva = placaAlvo || rota.placa || veiculo.placa;
        const veicIdReserva = rota.veiculo_id || veiculo.nome_frota || veiculo.id;

        let queryReservas = db.from('reservas')
          .update({
            status: 'CONCLUIDA',
            updated_at: dataHoraRetornoAtual,
            updated_by: (sessao?.email || rota.responsavel).toLowerCase().trim()
          })
          .eq('responsavel', rota.responsavel)
          .eq('status', 'CONFIRMADA')
          .lte('data_inicio', dataHoraRetornoAtual)
          .gte('data_fim', limiteToleranciaFim);

        if (placaReserva) {
          queryReservas = queryReservas.or(`placa.eq.${placaReserva},veiculo_id.eq.${placaReserva}`);
        } else if (veicIdReserva) {
          queryReservas = queryReservas.eq('veiculo_id', veicIdReserva);
        }

        await queryReservas;
      }
    } catch (resErr) {
      console.warn("Aviso ao processar reservas vinculadas:", resErr);
    }

    // 4. Limpeza da interface e recarregamento dos dados
    e.target.reset();
    if (typeof toggleOutroDestino === 'function') toggleOutroDestino('');
    document.getElementById('fim-detalhes-viagem')?.classList.add('hidden');
    if (typeof toggleAnomaliaInput === 'function') toggleAnomaliaInput(false);

    alert(`Rota #${rota.id} finalizada!\nConsumo: ~${litrosConsumidos} L (Média: ${medConsumo} km/L)\nTanque Virtual: ~${novoTanqueVirtual} L\nScore Eco: ${scoreEco} pts`);
    await carregarTodosDadosDoBanco();
    setSubTab('operacao', 'minhas-rotas');
  } catch (err) {
    console.error("Erro ao encerrar rota Web:", err);
    alert("Erro ao gravar retorno: " + (err.message || 'Verifique sua conexão.'));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="ph-bold ph-check text-lg"></i> Finalizar Rota`;
    }
  }
}

function formatarDataHora(dataIso) {
  if (!dataIso) return '-';
  const data = new Date(dataIso);
  if (isNaN(data.getTime())) return dataIso;

  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

// =========================================================================
// GOOGLE MAPS: VISUALIZAÇÃO DE TRAJETO NA ABA MINHAS ROTAS
// =========================================================================
let gMapHistorico = null;
let marcadoresHistorico = [];
let polylineHistorico = null;

function initGoogleMapsHistorico() {
  const container = document.getElementById('mapa-historico-rotas');
  if (!container || gMapHistorico || typeof google === 'undefined') return;

  const defaultCenter = { lat: -20.7633, lng: -41.5331 };

  gMapHistorico = new google.maps.Map(container, {
    center: defaultCenter,
    zoom: 11,
    mapTypeId: 'roadmap',
    disableDefaultUI: false,
    zoomControl: true,
    streetViewControl: false,
    fullscreenControl: false
  });
}

function limparElementosMapa() {
  if (marcadoresHistorico && marcadoresHistorico.length > 0) {
    marcadoresHistorico.forEach(m => m.setMap(null));
    marcadoresHistorico = [];
  }
  if (polylineHistorico) {
    polylineHistorico.setMap(null);
    polylineHistorico = null;
  }
}

async function plotarRotaNoMapa(rotaId) {
  initGoogleMapsHistorico();
  if (!gMapHistorico) return;

  const rota = (rotas || []).find(r => String(r.id) === String(rotaId));
  if (!rota) return;

  const lblStatus = document.getElementById('mapa-status-rota');
  const lblTipo = document.getElementById('mapa-tipo-tracado');
  if (lblStatus) {
    lblStatus.innerText = `Rota #${rota.id} (${rota.placa || rota.veiculo_id || ''})`.trim();
    lblStatus.className = 'text-[10px] font-mono font-extrabold text-slate-800 truncate max-w-[130px]';
  }

  document.querySelectorAll('#tabelaHistorico tr').forEach(tr => {
    tr.classList.remove('bg-emerald-100', 'border-l-4', 'border-emerald-600', 'font-bold');
    tr.classList.add('border-l-4', 'border-transparent');
  });

  const trAtual = document.getElementById(`tr-rota-${rota.id}`);
  if (trAtual) {
    trAtual.classList.remove('border-transparent');
    trAtual.classList.add('bg-emerald-100', 'border-l-4', 'border-emerald-600', 'font-bold', 'shadow-xs');
  }

  limparElementosMapa();

  const buscarLatLng = (endereco) => {
    return new Promise((resolve) => {
      if (!endereco || typeof google === 'undefined') return resolve(null);
      const chaveBase = (endereco || '').trim().toUpperCase();
      if (typeof COORDENADAS_BASES !== 'undefined' && COORDENADAS_BASES[chaveBase]) {
        return resolve(new google.maps.LatLng(COORDENADAS_BASES[chaveBase].lat, COORDENADAS_BASES[chaveBase].lng));
      }
      const geocoder = new google.maps.Geocoder();
      geocoder.geocode({ address: endereco + ', ES, Brasil' }, (results, status) => {
        if (status === 'OK' && results && results[0]) resolve(results[0].geometry.location);
        else resolve(null);
      });
    });
  };

  const bounds = new google.maps.LatLngBounds();

  let coords = rota.coordenadas;
  if (typeof coords === 'string') {
    try { coords = JSON.parse(coords); } catch (e) { coords = []; }
  }

  if (Array.isArray(coords) && coords.length >= 2) {
    if (lblTipo) lblTipo.innerText = 'Trajeto Real (Ajustado a Rodovias)';

    const pInicio = new google.maps.LatLng(Number(coords[0].lat), Number(coords[0].lng));
    const pFim = new google.maps.LatLng(Number(coords[coords.length - 1].lat), Number(coords[coords.length - 1].lng));

    const mInicio = new google.maps.Marker({
      position: pInicio,
      map: gMapHistorico,
      title: `Início: ${rota.origem || 'Origem'}`,
      label: 'A'
    });

    const mFim = new google.maps.Marker({
      position: pFim,
      map: gMapHistorico,
      title: `Fim: ${rota.destino || 'Em trânsito'}`,
      label: 'B'
    });

    marcadoresHistorico.push(mInicio, mFim);

    const intermediarios = coords.slice(1, -1);
    const waypoints = (intermediarios.length > 20
      ? intermediarios.filter((_, idx) => idx % Math.ceil(intermediarios.length / 20) === 0)
      : intermediarios
    ).map(p => ({
      location: new google.maps.LatLng(Number(p.lat), Number(p.lng)),
      stopover: false
    }));

    const directionsService = new google.maps.DirectionsService();

    directionsService.route({
      origin: pInicio,
      destination: pFim,
      waypoints: waypoints,
      optimizeWaypoints: false,
      travelMode: google.maps.TravelMode.DRIVING
    }, (result, status) => {
      if (status === 'OK' && result) {
        polylineHistorico = new google.maps.Polyline({
          path: result.routes[0].overview_path,
          geodesic: true,
          strokeColor: '#2563EB',
          strokeOpacity: 0.95,
          strokeWeight: 6,
          map: gMapHistorico
        });
        result.routes[0].overview_path.forEach(pt => bounds.extend(pt));
      } else {
        const fallbackPath = coords.map(p => new google.maps.LatLng(Number(p.lat), Number(p.lng)));
        polylineHistorico = new google.maps.Polyline({
          path: fallbackPath,
          geodesic: true,
          strokeColor: '#1E5E3A',
          strokeOpacity: 0.85,
          strokeWeight: 4,
          map: gMapHistorico
        });
        fallbackPath.forEach(pt => bounds.extend(pt));
      }

      gMapHistorico.fitBounds(bounds);

      google.maps.event.addListenerOnce(gMapHistorico, 'idle', () => {
        if (gMapHistorico.getZoom() > 16) {
          gMapHistorico.setZoom(16);
        }
      });
    });

    return;
  }

  const ptOrigem = await buscarLatLng(rota.origem || 'Alegre');
  const ptDestino = rota.destino ? await buscarLatLng(rota.destino) : null;

  if (ptOrigem) {
    const mOrigem = new google.maps.Marker({ position: ptOrigem, map: gMapHistorico, title: `Origem: ${rota.origem}`, label: 'A' });
    marcadoresHistorico.push(mOrigem);
    bounds.extend(ptOrigem);
  }

  if (ptDestino) {
    const mDestino = new google.maps.Marker({ position: ptDestino, map: gMapHistorico, title: `Destino: ${rota.destino}`, label: 'B' });
    marcadoresHistorico.push(mDestino);
    bounds.extend(ptDestino);
  }

  if (ptOrigem && ptDestino) {
    if (lblTipo) lblTipo.innerText = 'Traçado por Rodovia (Estimado)';
    const directionsService = new google.maps.DirectionsService();
    directionsService.route({
      origin: ptOrigem,
      destination: ptDestino,
      travelMode: google.maps.TravelMode.DRIVING
    }, (response, status) => {
      if (status === 'OK' && response) {
        polylineHistorico = new google.maps.Polyline({
          path: response.routes[0].overview_path,
          geodesic: true,
          strokeColor: '#1E5E3A',
          strokeOpacity: 0.85,
          strokeWeight: 4,
          map: gMapHistorico
        });
        gMapHistorico.fitBounds(bounds);
      } else {
        polylineHistorico = new google.maps.Polyline({
          path: [ptOrigem, ptDestino],
          geodesic: true,
          strokeColor: '#94a3b8',
          strokeOpacity: 0.7,
          strokeWeight: 2,
          map: gMapHistorico
        });
        gMapHistorico.fitBounds(bounds);
      }
    });
  } else if (ptOrigem) {
    if (lblTipo) lblTipo.innerText = 'Origem na Base';
    gMapHistorico.setCenter(ptOrigem);
    gMapHistorico.setZoom(14);
  }
}

// =========================================================================
// HELPER: FORMATAÇÃO DE CRONÔMETRO
// =========================================================================
function formatarTempoDecorrido(dataIso) {
  if (!dataIso) return "00h 00m 00s";
  const inicio = new Date(dataIso).getTime();
  const agora = new Date().getTime();
  const deltaMs = Math.max(0, agora - inicio);

  const totalSegundos = Math.floor(deltaMs / 1000);
  const horas = Math.floor(totalSegundos / 3600);
  const minutos = Math.floor((totalSegundos % 3600) / 60);
  const segundos = totalSegundos % 60;

  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(horas)}h ${pad(minutos)}m ${pad(segundos)}s`;
}

// =========================================================================
// OBTÉM O CAMINHO DA IMAGEM DO CARRO
// =========================================================================
function mapearImagemCarro(carro) {
  if (carro?.foto_url && carro.foto_url.trim() !== '') return carro.foto_url;
  if (carro?.icone_url && carro.icone_url.trim() !== '') return carro.icone_url;

  const ref = `${carro?.nome_frota || ''} ${carro?.marca || ''} ${carro?.identificador || ''}`.toUpperCase();

  if (ref.includes('MOBI')) return '/imagens/mobi.png';
  if (ref.includes('PEUGEOT') || ref.includes('208')) return '/imagens/pg.png';
  if (ref.includes('COMPASS') || ref.includes('JEEP')) return '/imagens/jeepcomp.png';
  if (ref.includes('GOL')) return '/imagens/gol.png';
  if (ref.includes('COROLLA')) return '/imagens/corolla.png';
  if (ref.includes('STRADA')) return '/imagens/strada.png';
  if (ref.includes('ARGO')) return '/imagens/argo.png';
  if (ref.includes('HB20')) return '/imagens/hb20.png';
  if (ref.includes('POLO')) return '/imagens/polo.png';
  if (ref.includes('KWID')) return '/imagens/kwid.png';
  if (ref.includes('ONIX')) return '/imagens/onix.png';
  if (ref.includes('C3')) return '/imagens/c3.png';
  if (ref.includes('CRONOS')) return '/imagens/cronos.png';
  if (ref.includes('VIRTUS')) return '/imagens/virtus.png';
  if (ref.includes('VOYAGE')) return '/imagens/voyage.png';
  if (ref.includes('LOGAN')) return '/imagens/logan.png';
  if (ref.includes('SAVEIRO')) return '/imagens/saveiro.png';
  if (ref.includes('OROCH')) return '/imagens/oroch.png';
  if (ref.includes('RENEGADE')) return '/imagens/renegade.png';
  if (ref.includes('T-CROSS')) return '/imagens/tcross.png';
  if (ref.includes('TRACKER')) return '/imagens/tracker.png';
  if (ref.includes('CRETA')) return '/imagens/creta.png';
  if (ref.includes('PULSE')) return '/imagens/pulse.png';
  if (ref.includes('FIORINO')) return '/imagens/fiorino.png';
  if (ref.includes('HILUX')) return '/imagens/hilux.png';

  return '/imagens/mobi.png';
}

function obterImagemVeiculo(v) {
  return mapearImagemCarro(v);
}

// =========================================================================
// GERADOR MODULAR DE CARD VISUAL
// =========================================================================
function montarCardVeiculoHTML(veiculo, options = {}) {
  const {
    rotaAtiva = null,
    acaoBotao = null,
    exibirTimer = false
  } = options;

  const vPlaca = (veiculo.placa || '').trim().toUpperCase();
  const vNome = (veiculo.nome_frota || veiculo.id || '').trim().toUpperCase();
  const nomeVeiculo = veiculo.nome_frota || veiculo.identificador || veiculo.placa || veiculo.id || 'Veículo';
  const isExterno = (veiculo.tipo_frota || '').toUpperCase() === 'EXTERNO';
  const isEmUso = (rotaAtiva != null) || veiculo.status === 'Em Uso';

  const imagemCarroFinal = mapearImagemCarro(veiculo);

  const rotasCarro = (typeof rotas !== 'undefined' ? rotas : []).filter(r => {
    const rPlaca = (r.placa || '').trim().toUpperCase();
    const rVeic = (r.veiculo_id ? String(r.veiculo_id) : '').trim().toUpperCase();
    return ((vPlaca && (rPlaca === vPlaca || rVeic === vPlaca)) || (vNome && rVeic === vNome)) &&
      r.status === 'Concluida' && Number(r.km_total) > 0 && Number(r.consumo_litros) > 0;
  });

  let mediaCalculada = 0;
  if (rotasCarro.length > 0) {
    const kmTot = rotasCarro.reduce((a, b) => a + Number(b.km_total || 0), 0);
    const litTot = rotasCarro.reduce((a, b) => a + Number(b.consumo_litros || 0), 0);
    if (kmTot > 0 && litTot > 0) mediaCalculada = kmTot / litTot;
  }
  if (mediaCalculada <= 3 || mediaCalculada >= 35) {
    mediaCalculada = ((Number(veiculo.consumo_min || 10) + Number(veiculo.consumo_max || 14)) / 2);
  }

  const capTanque = Number(veiculo.tanque || 47);
  let litrosAtuais = capTanque;

  if (!isExterno) {
    const ultimosAbasts = (typeof abastecimentos !== 'undefined' ? abastecimentos : [])
      .filter(a => {
        const aPlaca = (a.placa || '').trim().toUpperCase();
        const aVeic = (a.veiculo_id ? String(a.veiculo_id) : '').trim().toUpperCase();
        return (vPlaca && (aPlaca === vPlaca || aVeic === vPlaca)) || (vNome && aVeic === vNome);
      })
      .sort((a, b) => new Date(b.data_hora) - new Date(a.data_hora));

    const dataUltimoAbast = ultimosAbasts[0]?.data_hora ? new Date(ultimosAbasts[0].data_hora).getTime() : 0;

    const rotasPosAbast = (typeof rotas !== 'undefined' ? rotas : []).filter(r => {
      const rPlaca = (r.placa || '').trim().toUpperCase();
      const rVeic = (r.veiculo_id ? String(r.veiculo_id) : '').trim().toUpperCase();
      const bateuCarro = (vPlaca && (rPlaca === vPlaca || rVeic === vPlaca)) || (vNome && rVeic === vNome);
      const dataRota = new Date(r.data_saida || r.data_retorno || 0).getTime();
      return bateuCarro && r.status === 'Concluida' && dataRota >= dataUltimoAbast;
    });

    const litrosConsumidosPosAbast = rotasPosAbast.reduce((acc, r) => {
      let l = Number(r.consumo_litros || 0);
      if ((!l || isNaN(l) || l <= 0) && Number(r.km_total) > 0) {
        l = Number(r.km_total) / (mediaCalculada > 0 ? mediaCalculada : 12.3);
      }
      return acc + l;
    }, 0);

    if (litrosConsumidosPosAbast > 0) {
      litrosAtuais = Math.max(0, capTanque - litrosConsumidosPosAbast);
    } else if (veiculo.tanque_virtual !== null && veiculo.tanque_virtual !== undefined) {
      litrosAtuais = Number(veiculo.tanque_virtual);
    }

    litrosAtuais = Number(litrosAtuais.toFixed(1));
  }

  let segmentosHTML = '';
  if (!isExterno) {
    const totalSegmentos = 16;
    const proporcao = Math.max(0, Math.min(1, capTanque > 0 ? (litrosAtuais / capTanque) : 1));
    const segmentosCheios = Math.round(proporcao * totalSegmentos);

    for (let i = totalSegmentos; i >= 1; i--) {
      const estaCheio = i <= segmentosCheios;
      let corSegmento = 'bg-slate-800';
      if (estaCheio) {
        if (i === 1) corSegmento = 'bg-rose-600 shadow-sm';
        else if (i === 2) corSegmento = 'bg-amber-500';
        else if (isEmUso) corSegmento = i <= 6 ? 'bg-amber-600' : 'bg-amber-400';
        else corSegmento = i <= 6 ? 'bg-emerald-600' : 'bg-emerald-400';
      }
      segmentosHTML += `<div class="h-1 rounded-xs ${corSegmento}"></div>`;
    }
  }

  let condutorNome = '';
  if (isEmUso && rotaAtiva) {
    condutorNome = obterNomeMotoristaFormatado(rotaAtiva.responsavel);
  } else if (isExterno && veiculo.motorista_autorizado) {
    condutorNome = obterNomeMotoristaFormatado(veiculo.motorista_autorizado);
  }

  let timerHTML = '';
  if (exibirTimer && rotaAtiva?.data_saida) {
    const tempoInicial = formatarTempoDecorrido(rotaAtiva.data_saida);
    timerHTML = `
      <div class="bg-black/60 border border-amber-500/40 rounded-xl px-3.5 py-2 mb-3 flex items-center justify-between text-xs shadow-inner">
        <div class="flex items-center gap-2 text-amber-400 font-bold uppercase tracking-wider text-[10px]">
          <i class="ph-bold ph-timer text-sm animate-pulse"></i>
          <span>Tempo de Rota</span>
        </div>
        <span class="font-mono font-black text-amber-300 text-sm" data-timer-start="${rotaAtiva.data_saida}">
          ${tempoInicial}
        </span>
      </div>
    `;
  }

  let mioloHTML = '';
  if (isExterno) {
    mioloHTML = `
      <div class="space-y-3">
        <div class="flex justify-between items-baseline border-b border-white/5 pb-2">
          <span class="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Hodômetro Registrado</span>
          <span class="font-mono font-black text-white text-xl tracking-tight">${Number(veiculo.km_atual || 0).toLocaleString('pt-BR')} km</span>
        </div>
        <div class="bg-black/40 p-3 rounded-xl border border-white/5 space-y-1 text-xs">
          <div class="flex justify-between items-baseline">
            <span class="text-slate-300 text-[11px]">Consumo Médio:</span>
            <span class="font-mono font-bold text-cyan-300">${Number(mediaCalculada).toFixed(1)} km/L</span>
          </div>
          <span class="text-[10px] text-slate-400 block font-medium">Veículo Terceirizado</span>
        </div>
      </div>
    `;
  } else {
    mioloHTML = `
      <div class="grid grid-cols-12 gap-3 items-center">
        <div class="col-span-4 flex flex-col items-center border-r border-white/10 pr-2">
          <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Tanque</span>
          <div class="w-5 flex flex-col gap-[2px] bg-black/80 p-1 rounded-md border border-slate-700/80">
            ${segmentosHTML}
          </div>
          <span class="text-[10px] font-mono ${isEmUso ? 'text-amber-300' : 'text-emerald-400'} font-extrabold mt-2 text-center">
            ${Math.round(litrosAtuais)}/${capTanque} L
          </span>
        </div>

        <div class="col-span-8 pl-1 space-y-2.5">
          <div>
            <span class="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">
              ${rotaAtiva ? 'Hodômetro de Retorno' : 'Hodômetro Registrado'}
            </span>
            <span class="font-mono font-black text-white text-lg tracking-tight">
              ${Number(veiculo.km_atual || 0).toLocaleString('pt-BR')} km
            </span>
          </div>
          <div class="bg-black/40 p-2.5 rounded-xl border border-white/5 space-y-0.5 text-xs">
            ${rotaAtiva ? `
              <div class="flex justify-between items-baseline">
                <span class="text-slate-300 text-[11px]">Origem:</span>
                <span class="font-medium text-amber-200 truncate max-w-[120px]">${rotaAtiva.origem || 'Base'}</span>
              </div>
              <span class="text-[10px] text-slate-400 block">Saída: ${Number(rotaAtiva.km_saida).toLocaleString('pt-BR')} km</span>
            ` : `
              <div class="flex justify-between items-baseline">
                <span class="text-slate-300 text-[11px]">Consumo Médio:</span>
                <span class="font-mono font-bold text-emerald-300">${Number(mediaCalculada).toFixed(1)} km/L</span>
              </div>
              <span class="text-[10px] text-slate-400 block">Capacidade total: ${capTanque} L</span>
            `}
          </div>
        </div>
      </div>
    `;
  }

  const estiloBg = isEmUso
    ? "background: linear-gradient(180deg, #2b221b 0%, #1e1713 100%); border: 1px solid rgba(217,119,6,0.35);"
    : (isExterno
      ? "background: linear-gradient(180deg, #182230 0%, #0f172a 100%); border: 1px solid rgba(255,255,255,0.1);"
      : "background: linear-gradient(180deg, #211f1d 0%, #171514 100%); border: 1px solid rgba(255,255,255,0.08);");

  return `
    <div class="relative rounded-3xl p-5 shadow-2xl flex flex-col justify-between text-white overflow-hidden min-h-[420px] w-full transition" style="${estiloBg}">
      <div>
        <div class="flex justify-between items-start mb-2">
          <div class="space-y-1.5">
            <div class="flex items-center gap-2">
              <span class="text-[10px] font-bold uppercase tracking-wider ${isEmUso ? 'bg-amber-500/25 text-amber-300 border border-amber-400/40 animate-pulse' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'} px-2 py-0.5 rounded-full backdrop-blur">
                ● ${isEmUso ? 'Em Rota' : 'Disponível'}
              </span>
              <span class="text-[10px] font-bold ${isExterno ? 'bg-indigo-600/80 text-white' : 'bg-slate-900/80 text-slate-300 border border-white/10'} px-1.5 py-0.5 rounded">
                ${isExterno ? 'EXTERNO' : 'FROTA'}
              </span>
            </div>

            <h3 class="text-xl font-black text-white leading-tight tracking-wide">${nomeVeiculo}</h3>
            <p class="text-xs text-slate-300">${veiculo.marca || '-'}</p>

            <div class="placa-mercosul mt-1">
              <div class="placa-mercosul-header">
                <span class="text-[4px] text-white font-black tracking-tighter">BRASIL</span>
                <span class="w-1.5 h-1 bg-yellow-400 rounded-xs"></span>
              </div>
              <span class="placa-mercosul-txt text-xs">${veiculo.placa || 'SEM-PLACA'}</span>
            </div>
          </div>

          <div class="w-24 h-16 flex items-center justify-end">
            <img src="${imagemCarroFinal}" 
                 alt="${nomeVeiculo}" 
                 class="max-h-14 max-w-full object-contain filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.7)]" 
                 onerror="this.onerror=null; this.src='/imagens/mobi.png';" />
          </div>
        </div>

        <div class="relative z-10 bg-[#141211]/80 backdrop-blur-md rounded-2xl p-4 border border-white/10 my-3 shadow-inner">
          ${timerHTML}
          ${mioloHTML}
          <p class="text-[10px] text-slate-400 italic mt-2.5 truncate border-t border-white/5 pt-2">
            ${condutorNome ? `Condutor: <b class="text-white">${condutorNome}</b>` : (veiculo.anomalias || 'Sem anomalias registradas')}
          </p>
        </div>
      </div>

      ${acaoBotao ? `
        <div class="mt-2">
          <button type="button" onclick="${acaoBotao.onclick}" class="w-full ${acaoBotao.cor} font-black py-3 rounded-xl text-xs uppercase tracking-wider transition shadow-lg flex items-center justify-center gap-1.5">
            ${acaoBotao.texto}
          </button>
        </div>
      ` : ''}
    </div>
  `;
}

function renderPreviewCardSaida() {
  const container = document.getElementById('preview-card-saida');
  if (!container) return;

  const vId = document.getElementById('form-inicio-veiculo')?.value;
  const veiculo = (veiculos || []).find(v =>
    String(v.id) === String(vId) ||
    String(v.uuid_veiculos) === String(vId) ||
    String(v.placa) === String(vId) ||
    String(v.nome_frota) === String(vId)
  );

  if (veiculo) {
    container.innerHTML = montarCardVeiculoHTML(veiculo, {
      exibirTimer: false,
      acaoBotao: {
        texto: 'Iniciar Rota &rarr;',
        cor: 'bg-[#15803d] hover:bg-[#166534]',
        onclick: "document.getElementById('btn-submit-inicio').click()"
      }
    });
  } else {
    container.innerHTML = `
      <div class="min-h-[420px] flex items-center justify-center border-2 border-dashed border-slate-200 rounded-3xl p-6 text-slate-400 text-xs font-semibold text-center w-full">
        Selecione um veículo ao lado para visualizar a telemetria e o status.
      </div>`;
  }
}

function renderPreviewCardRetorno() {
  const container = document.getElementById('preview-card-retorno');
  if (!container) return;

  const rotaId = document.getElementById('form-fim-rota-select')?.value;
  const rota = (rotas || []).find(r => String(r.id) === String(rotaId));

  if (rota) {
    const veiculo = (veiculos || []).find(v =>
      String(v.id) === String(rota.veiculo_id) ||
      String(v.uuid_veiculos) === String(rota.veiculo_id) ||
      String(v.nome_frota) === String(rota.veiculo_id) ||
      String(v.placa) === String(rota.veiculo_id)
    ) || { nome_frota: rota.veiculo_id, placa: rota.placa, km_atual: rota.km_saida, tanque: 47 };

    container.innerHTML = montarCardVeiculoHTML(veiculo, {
      rotaAtiva: rota,
      exibirTimer: true,
      acaoBotao: {
        texto: 'Encerrar Rota &rarr;',
        cor: 'bg-[#d97706] hover:bg-[#b45309]',
        onclick: "document.getElementById('btn-submit-fim').click()"
      }
    });
  } else {
    container.innerHTML = `
      <div class="min-h-[420px] flex items-center justify-center border-2 border-dashed border-slate-200 rounded-3xl p-6 text-slate-400 text-xs font-semibold text-center w-full">
        Selecione uma rota ativa ao lado para conferir os dados da viagem e o tempo de percurso.
      </div>`;
  }
}

function aoMudarVeiculoInicio() {
  atualizarKmInicialPreenchido();
  renderPreviewCardSaida();
}

function aoMudarRotaFim() {
  selecionarRotaFim();
  renderPreviewCardRetorno();
}

function toggleMotoristaExterno(prefixo) {
  const selectTipo = document.getElementById(`${prefixo}-v-tipofrota`);
  const box = document.getElementById(`box-${prefixo}-motorista-externo`);
  if (!box || !selectTipo) return;

  const tipo = (selectTipo.value || '').toUpperCase();
  if (tipo === 'EXTERNO') {
    box.classList.remove('hidden');
    box.style.display = 'block';
    popularSelectMotoristas(`${prefixo}-v-motorista`);
  } else {
    box.classList.add('hidden');
    box.style.display = 'none';
    const sel = document.getElementById(`${prefixo}-v-motorista`);
    if (sel) sel.value = '';
  }
}

function popularSelectMotoristas(selectId, valorSelecionado = '') {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  sel.innerHTML = '<option value="">Selecione o condutor autorizado...</option>';

  const lista = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : [];
  lista.forEach(u => {
    const opt = document.createElement('option');
    opt.value = (u.email || '').toLowerCase().trim();
    opt.textContent = `${u.nome || u.email} (${u.email})`;
    if (valorSelecionado && opt.value === valorSelecionado.toLowerCase().trim()) {
      opt.selected = true;
    }
    sel.appendChild(opt);
  });
}

// =========================================================================
// 6. GESTÃO DE VEÍCULOS (EXCLUSIVO ADMIN MASTER)
// =========================================================================
function veiculoVisivelParaUsuario(v, user) {
  const tipo = (v?.tipo_frota || '').toUpperCase().trim();
  const isExterno = tipo.includes('EXTERN') || tipo.includes('ESPORADIC');

  if (!isExterno) return true;

  const emailUsuario = (user?.email || '').toLowerCase().trim();
  const adminPadrao = ADMIN_EMAIL.toLowerCase().trim();
  const ehAdmin = emailUsuario === adminPadrao;

  if (ehAdmin) return true;

  const motoristaAutorizado = (v?.motorista_autorizado || '').toLowerCase().trim();
  if (!motoristaAutorizado) return false;

  if (emailUsuario === motoristaAutorizado) return true;
  if (user?.nome && user.nome.toLowerCase().trim() === motoristaAutorizado) return true;
  if (user?.id && String(user.id).trim() === motoristaAutorizado) return true;

  return false;
}

async function handleCadVeiculo(e) {
  e.preventDefault();

  if (typeof ehAdminMaster === 'function' && !ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode cadastrar veículos.");
    return;
  }

  const placa = (document.getElementById('cad-v-placa')?.value || '').toUpperCase().trim();
  const idInformado = (document.getElementById('cad-v-id')?.value || '').toUpperCase().trim();
  const marca = (document.getElementById('cad-v-marca')?.value || '').trim();
  const modeloRef = document.getElementById('cad-v-referencia')?.value || null;
  const ano = parseInt(document.getElementById('cad-v-ano')?.value, 10) || null;

  const tanque = parseFloat(document.getElementById('cad-v-tanque')?.value) || 0;
  const kmInicial = parseFloat(document.getElementById('cad-v-kminicial')?.value) || 0;

  const kmRevisao = parseFloat(document.getElementById('cad-v-kmrevisao')?.value) || 0;
  const intervaloRevisao = parseFloat(document.getElementById('cad-v-intervalorevisao')?.value) || 10000;

  const gasUrb = parseFloat(document.getElementById('cad-v-gas-urb')?.value);
  const gasRod = parseFloat(document.getElementById('cad-v-gas-rod')?.value);
  const etaUrb = parseFloat(document.getElementById('cad-v-eta-urb')?.value);
  const etaRod = parseFloat(document.getElementById('cad-v-eta-rod')?.value);

  const consumosInformados = [gasUrb, gasRod, etaUrb, etaRod].filter(v => !isNaN(v) && v > 0);
  const consumoMin = consumosInformados.length > 0
    ? Math.min(...consumosInformados)
    : (parseFloat(document.getElementById('cad-v-consumomin')?.value) || 0);
  const consumoMax = consumosInformados.length > 0
    ? Math.max(...consumosInformados)
    : (parseFloat(document.getElementById('cad-v-consumomax')?.value) || 0);

  const tipoFrota = document.getElementById('cad-v-tipofrota')?.value || 'PROPRIO';
  const motoristaAutorizado = tipoFrota === 'EXTERNO'
    ? document.getElementById('cad-v-motorista')?.value?.trim().toLowerCase()
    : null;

  if (tipoFrota === 'EXTERNO' && !motoristaAutorizado) {
    alert("Por favor, selecione o motorista autorizado para este carro externo.");
    return;
  }

  if (!placa) {
    alert("Informe a placa do veículo.");
    return;
  }

  const novoCarro = {
    nome_frota: idInformado || placa,
    placa: placa,
    marca: marca,
    tanque: tanque,
    consumo_min: consumoMin,
    consumo_max: consumoMax,
    km_atual: kmInicial,
    km_ultima_revisao: kmRevisao,
    km_intervalo_revisao: intervaloRevisao,
    tipo_frota: tipoFrota,
    motorista_autorizado: motoristaAutorizado || null,
    status: 'Disponivel',
    anomalias: ''
  };

  if (ano) novoCarro.ano = ano;
  if (modeloRef) novoCarro.modelo_referencia_id = modeloRef;
  /*if (motoristaAutorizado && tipoFrota === 'EXTERNO') {
    novoCarro.motorista_autorizado = motoristaAutorizado;
  }*/

  try {
    const { error } = await db.from('veiculos').insert([novoCarro]);
    if (error) throw error;

    e.target.reset();
    alert(`✅ Veículo [${novoCarro.placa}] cadastrado com sucesso!`);
    await carregarTodosDadosDoBanco();
  } catch (err) {
    console.error("Erro ao cadastrar veículo:", err);
    alert("Erro ao cadastrar veículo: " + err.message);
  }
}

function abrirModalEditVeiculo(veiculoId) {
  if (typeof ehAdminMaster === 'function' && !ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode editar veículos.");
    return;
  }

  const v = (typeof veiculos !== 'undefined' ? veiculos : []).find(item =>
    String(item.id) === String(veiculoId) ||
    String(item.uuid_veiculos) === String(veiculoId) ||
    String(item.placa) === String(veiculoId)
  );

  if (!v) {
    console.error("Veículo não encontrado para edição:", veiculoId);
    return;
  }

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = (val !== undefined && val !== null) ? val : '';
  };

  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.innerText = txt || '';
  };

  setVal('edit-v-id', v.uuid_veiculos || v.id);
  setText('modal-edit-v-title', v.placa || v.nome_frota || v.id);
  setVal('edit-v-placa', v.placa || '');
  setVal('edit-v-marca', v.marca || '');
  setVal('edit-v-tanque', v.tanque || 0);
  setVal('edit-v-consumomin', v.consumo_min || 0);
  setVal('edit-v-consumomax', v.consumo_max || 0);
  setVal('edit-v-kmatual', v.km_atual || 0);
  setVal('edit-v-kmrevisao', v.km_ultima_revisao || 0);
  setVal('edit-v-intervalorevisao', v.km_intervalo_revisao || 10000);
  setVal('edit-v-status', v.status || 'Disponivel');
  setVal('edit-v-anomalias', v.anomalias || '');

  const selectTipo = document.getElementById('edit-v-tipofrota');
  if (selectTipo) {
    const tipo = (v.tipo_frota || 'PROPRIO').toUpperCase();
    selectTipo.value = tipo;
    toggleMotoristaExterno('edit');
    if (tipo === 'EXTERNO') {
      popularSelectMotoristas('edit-v-motorista', v.motorista_autorizado || '');
    }
  }

  document.getElementById('edit-v-anomalias').value = v.anomalias || '';
  document.getElementById('modal-edit-veiculo').classList.remove('hidden');
}

function fecharModalEditVeiculo() {
  document.getElementById('modal-edit-veiculo').classList.add('hidden');
}

async function handleSalvarEditVeiculo(e) {
  if (e && typeof e.preventDefault === 'function') {
    e.preventDefault();
  }

  if (typeof ehAdminMaster === 'function' && !ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode alterar veículos.");
    return;
  }

  const getVal = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  };

  const getNum = (id, fallback = 0) => {
    const el = document.getElementById(id);
    if (!el || !el.value) return fallback;
    const limpo = String(el.value).replace(',', '.');
    const n = parseFloat(limpo);
    return isNaN(n) ? fallback : n;
  };

  const idChave = getVal('edit-v-id');
  const placaVal = getVal('edit-v-placa').toUpperCase();
  const tipoFrotaVal = getVal('edit-v-tipofrota') || 'PROPRIO';

  if (!idChave && !placaVal) {
    alert("Erro: Identificador do veículo não encontrado no formulário.");
    return;
  }

  const selectRef = document.getElementById('edit-v-referencia');
  let textoModelo = '';
  if (selectRef && selectRef.selectedIndex >= 0 && selectRef.value) {
    textoModelo = selectRef.options[selectRef.selectedIndex].text.split('(')[0].trim();
  }

  const dadosAtualizados = {
    placa: placaVal,
    marca: getVal('edit-v-marca'),
    tanque: getNum('edit-v-tanque', 0),
    consumo_min: getNum('edit-v-consumomin', 0),
    consumo_max: getNum('edit-v-consumomax', 0),
    km_atual: getNum('edit-v-kmatual', 0),
    km_ultima_revisao: getNum('edit-v-kmrevisao', 0),
    km_intervalo_revisao: getNum('edit-v-intervalorevisao', 10000),
    status: getVal('edit-v-status') || 'Disponivel',
    tipo_frota: tipoFrotaVal,
    anomalias: getVal('edit-v-anomalias')
  };

  const btnSalvar = document.querySelector('#modal-edit-veiculo button[type="submit"]') ||
    document.querySelector('#formEditVeiculo button[type="submit"]');
  if (btnSalvar) {
    btnSalvar.disabled = true;
    btnSalvar.innerHTML = `<i class="ph-bold ph-spinner animate-spin"></i> Salvando...`;
  }

  try {
    let atualizado = false;

    if (idChave) {
      const { data: dataUuid, error: errUuid } = await db
        .from('veiculos')
        .update(dadosAtualizados)
        .or(`uuid_veiculos.eq.${idChave},id.eq.${idChave}`)
        .select();

      if (!errUuid && dataUuid && dataUuid.length > 0) {
        atualizado = true;
      }
    }

    if (!atualizado && placaVal) {
      const { data: dataPlaca, error: errPlaca } = await db
        .from('veiculos')
        .update(dadosAtualizados)
        .eq('placa', placaVal)
        .select();

      if (errPlaca) throw errPlaca;
      if (dataPlaca && dataPlaca.length > 0) {
        atualizado = true;
      }
    }

    if (!atualizado) {
      throw new Error("Nenhum registro correspondente foi localizado para atualização.");
    }

    fecharModalEditVeiculo();
    alert(`✅ Veículo [${dadosAtualizados.placa}] atualizado com sucesso!`);
    await carregarTodosDadosDoBanco();
  } catch (err) {
    console.error("Erro ao atualizar veículo:", err);
    alert("Erro ao atualizar veículo: " + (err.message || 'Verifique sua conexão.'));
  } finally {
    if (btnSalvar) {
      btnSalvar.disabled = false;
      btnSalvar.innerHTML = `<i class="ph-bold ph-check"></i> Salvar Alterações`;
    }
  }
}

async function handleApagarVeiculo(veiculoId) {
  if (!ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode excluir veículos.");
    return;
  }

  const veic = veiculos.find(v =>
    String(v.id) === String(veiculoId) ||
    String(v.uuid_veiculos) === String(veiculoId) ||
    String(v.placa) === String(veiculoId)
  );

  const identificadorVisual = veic ? `${veic.nome_frota || veic.id} [${veic.placa || 'Sem Placa'}]` : veiculoId;

  const querDesativar = confirm(
    `Gerenciamento de Veículo:\n\n` +
    `Deseja DESATIVAR o veículo ${identificadorVisual} (marcar como 'Fora de Uso')?\n\n` +
    `• [OK] para DESATIVAR (mantém histórico).\n` +
    `• [Cancelar] para EXCLUIR DEFINITIVAMENTE.`
  );

  try {
    if (querDesativar) {
      const { error } = await db
        .from('veiculos')
        .update({ status: 'Fora de Uso' })
        .or(`uuid_veiculos.eq.${veiculoId},id.eq.${veiculoId},placa.eq.${veiculoId}`);

      if (error) throw error;
      alert(`✅ Veículo ${identificadorVisual} desativado com sucesso!`);
    } else {
      const confirmaExclusao = confirm(`⚠️ Deseja realmente APAGAR permanentemente o veículo ${identificadorVisual}?`);
      if (!confirmaExclusao) return;

      const { error } = await db
        .from('veiculos')
        .delete()
        .or(`uuid_veiculos.eq.${veiculoId},id.eq.${veiculoId},placa.eq.${veiculoId}`);

      if (error) throw error;
      alert(`✅ Veículo ${identificadorVisual} excluído com sucesso!`);
    }

    await carregarTodosDadosDoBanco();
  } catch (err) {
    alert("Erro na operação: " + err.message);
  }
}

// =========================================================================
// 7. GESTÃO DE USUÁRIOS (EXCLUSIVO ADMIN MASTER)
// =========================================================================
function toggleVerSenhaEdicao() {
  const input = document.getElementById('edit-u-senha');
  const icone = document.getElementById('icone-senha-edit');
  if (!input) return;
  if (input.type === 'text') {
    input.type = 'password';
    if (icone) {
      icone.classList.remove('ph-eye');
      icone.classList.add('ph-eye-slash');
    }
  } else {
    input.type = 'text';
    if (icone) {
      icone.classList.remove('ph-eye-slash');
      icone.classList.add('ph-eye');
    }
  }
}

async function handleCadUsuario(e) {
  e.preventDefault();
  if (!ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode cadastrar usuários.");
    return;
  }

  const nome = document.getElementById('cad-u-nome').value.trim();
  const email = document.getElementById('cad-u-email').value.trim().toLowerCase();
  const senha = document.getElementById('cad-u-senha').value.trim();

  // Declaração da CNH e status inicial que estavam faltando
  const cnhInput = (document.getElementById('cad-u-cnh')?.value || '').trim();
  const cnhValida = typeof validarNumeroCNH === 'function' ? validarNumeroCNH(cnhInput) : false;
  const statusInicial = cnhValida ? 'Ativo' : 'Inativo';
  const cnhFinal = cnhValida ? cnhInput.replace(/\D/g, '') : (cnhInput || '');

  if (senha.length < 6) {
    alert("⚠️ A senha deve ter no mínimo 6 caracteres (exigência do Supabase Auth).");
    return;
  }

  try {
    const authClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });

    const { data: authData, error: authError } = await authClient.auth.signUp({
      email: email,
      password: senha,
      options: {
        data: {
          nome: nome,
          cnh: cnhFinal,
          perfil: 'motorista'
        }
      }
    });

    if (authError) throw authError;
    if (!authData?.user?.id) {
      throw new Error("Não foi possível gerar o ID do usuário no Authentication.");
    }

    const novoUsuario = {
      id: authData.user.id,
      nome: nome,
      email: email,
      cnh: cnhFinal,
      status: statusInicial,
      perfil: 'motorista'
    };

    const { error: dbError } = await db.from('usuarios').insert([novoUsuario]);
    if (dbError) throw dbError;

    e.target.reset();
    if (statusInicial === 'Ativo') {
      alert(`✅ Usuário ${novoUsuario.nome} cadastrado e ATIVO com sucesso!`);
    } else {
      alert(`⚠️ Usuário ${novoUsuario.nome} cadastrado como INATIVO (CNH pendente ou incompleta).`);
    }

    await carregarTodosDadosDoBanco();
  } catch (err) {
    alert("Erro ao cadastrar usuário: " + err.message);
  }
}

function abrirModalEditUsuario(usuarioId) {
  if (!ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode editar usuários.");
    return;
  }

  const u = usuarios.find(item => String(item.id) === String(usuarioId));
  if (!u) return;

  const elId = document.getElementById('edit-u-id');
  const elNome = document.getElementById('edit-u-nome');
  const elEmail = document.getElementById('edit-u-email');
  const elCnh = document.getElementById('edit-u-cnh');
  const elStatus = document.getElementById('edit-u-status');

  if (elId) elId.value = u.id;
  if (elNome) elNome.value = u.nome || '';
  if (elEmail) elEmail.value = u.email || '';
  if (elCnh) elCnh.value = u.cnh || '';
  if (elStatus) {
    elStatus.value = u.status || (validarNumeroCNH(u.cnh) ? 'Ativo' : 'Inativo');
  }

  const modal = document.getElementById('modal-edit-usuario');
  if (modal) modal.classList.remove('hidden');
}

function fecharModalEditUsuario() {
  const modal = document.getElementById('modal-edit-usuario');
  if (modal) modal.classList.add('hidden');
}

async function handleSalvarEditUsuario(e) {
  e.preventDefault();
  if (!ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode salvar alterações em usuários.");
    return;
  }

  const id = document.getElementById('edit-u-id').value;
  const cnhInput = (document.getElementById('edit-u-cnh')?.value || '').trim();

  if (!validarNumeroCNH(cnhInput)) {
    alert("⚠️ CNH inválida! Digite exatamente 11 dígitos numéricos válidos.");
    document.getElementById('edit-u-cnh')?.focus();
    return;
  }

  const dadosAtualizados = {
    nome: document.getElementById('edit-u-nome').value.trim(),
    email: document.getElementById('edit-u-email').value.trim().toLowerCase(),
    cnh: cnhInput.replace(/\D/g, ''),
    status: document.getElementById('edit-u-status')?.value || 'Ativo'
  };

  try {
    const { error } = await db.from('usuarios').update(dadosAtualizados).eq('id', id);
    if (error) throw error;

    fecharModalEditUsuario();
    alert("✅ Condutor atualizado com sucesso!");
    await carregarTodosDadosDoBanco();
  } catch (err) {
    alert("Erro ao atualizar usuário: " + err.message);
  }
}

async function handleApagarUsuario(usuarioId, nome) {
  if (!ehAdminMaster()) {
    alert("Permissão negada: Apenas o administrador geral pode excluir usuários.");
    return;
  }

  const confirmacao = confirm(`Deseja realmente APAGAR o usuário "${nome}"?`);
  if (!confirmacao) return;

  try {
    const { error } = await db.from('usuarios').delete().eq('id', usuarioId);
    if (error) throw error;

    alert(`Usuário ${nome} removido com sucesso!`);
    await carregarTodosDadosDoBanco();
  } catch (err) {
    alert("Erro ao excluir usuário: " + err.message);
  }
}

// =========================================================================
// 8. RENDERIZAÇÃO DE TABELAS, RANKING E KPIS
// =========================================================================
function renderRankingEcoDriving() {
  const tbody = document.getElementById('grid-eco-ranking');
  const kpiEco = document.getElementById('kpi-eco-score');
  const kpiSubEco = document.getElementById('kpi-sub-eco');
  const kpiAuditoria = document.getElementById('kpi-alertas-auditoria');
  const boxAlerta = document.getElementById('alerta-box-auditoria');
  const boxAlertaTexto = document.getElementById('alerta-box-texto');

  const rotasValidas = (rotas || []).filter(r =>
    r.status === 'Concluida' && Number(r.km_total) > 0
  );

  const listaAuditorias = (typeof auditorias !== 'undefined' && Array.isArray(auditorias)) ? auditorias : [];
  const alertasPendentes = listaAuditorias.filter(a => a.status_resolucao === 'PENDENTE');

  if (kpiAuditoria) {
    kpiAuditoria.innerText = alertasPendentes.length;
  }

  if (boxAlerta) {
    if (alertasPendentes.length > 0) {
      boxAlerta.classList.remove('hidden');
      if (boxAlertaTexto) {
        boxAlertaTexto.innerText = `${alertasPendentes.length} pendência(s) encontrada(s): verifique desvios de combustível ou revisões iminentes.`;
      }
    } else {
      boxAlerta.classList.add('hidden');
    }
  }

  if (!tbody) return;

  if (rotasValidas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-emerald-200/50 text-xs">Nenhuma rota concluída com telemetria no momento.</td></tr>`;
    if (kpiEco) kpiEco.innerHTML = `-- <span class="text-xs text-emerald-300 font-normal">pts</span>`;
    return;
  }

  const agora = new Date();
  const mesAtual = agora.getMonth();
  const anoAtual = agora.getFullYear();

  const agrupadoPorMotorista = {};

  rotasValidas.forEach(r => {
    const chave = (r.responsavel || 'Indefinido').toLowerCase().trim();
    if (!agrupadoPorMotorista[chave]) {
      agrupadoPorMotorista[chave] = {
        responsavelOriginal: r.responsavel,
        nomeExibicao: obterNomeMotoristaFormatado(r.responsavel),
        totalKm: 0,
        totalLitros: 0,
        rotasGerais: 0,
        somaScoreGeral: 0,
        rotasMes: 0,
        somaScoreMes: 0
      };
    }

    const km = Number(r.km_total || 0);
    const litros = Number(r.consumo_litros || 0);

    let scoreRota = Number(r.score_eco);
    if (!scoreRota || isNaN(scoreRota)) {
      const mediaEsperada = Number(r.media_esperada_rota || 12.3);
      const mediaReal = (km > 0 && litros > 0) ? (km / litros) : mediaEsperada;
      scoreRota = Math.min(100, Math.max(0, (mediaReal / mediaEsperada) * 100));
    }

    agrupadoPorMotorista[chave].totalKm += km;
    agrupadoPorMotorista[chave].totalLitros += litros;
    agrupadoPorMotorista[chave].rotasGerais += 1;
    agrupadoPorMotorista[chave].somaScoreGeral += scoreRota;

    const dataRef = new Date(r.data_retorno || r.data_saida || r.created_at);
    if (!isNaN(dataRef.getTime()) && dataRef.getMonth() === mesAtual && dataRef.getFullYear() === anoAtual) {
      agrupadoPorMotorista[chave].rotasMes += 1;
      agrupadoPorMotorista[chave].somaScoreMes += scoreRota;
    }
  });

  const ranking = Object.values(agrupadoPorMotorista).map(m => {
    const scoreTotal = Number((m.somaScoreGeral / m.rotasGerais).toFixed(1));
    const scoreMes = m.rotasMes > 0 ? Number((m.somaScoreMes / m.rotasMes).toFixed(1)) : null;
    const mediaKmL = m.totalLitros > 0 ? Number((m.totalKm / m.totalLitros).toFixed(2)) : 0;

    return {
      ...m,
      scoreTotal,
      scoreMes,
      mediaKmL
    };
  }).sort((a, b) => {
    const pontuacaoA = a.scoreMes !== null ? a.scoreMes : a.scoreTotal;
    const pontuacaoB = b.scoreMes !== null ? b.scoreMes : b.scoreTotal;
    return pontuacaoB - pontuacaoA;
  });

  if (kpiEco && ranking.length > 0) {
    const scoreGeral = (ranking.reduce((acc, cur) => acc + cur.scoreTotal, 0) / ranking.length).toFixed(1);
    kpiEco.innerHTML = `${scoreGeral} <span class="text-xs text-emerald-300 font-normal">pts</span>`;
    if (kpiSubEco) {
      kpiSubEco.innerHTML = `<i class="ph-bold ph-leaf"></i> Desempenho geral ponderado`;
    }
  }

  tbody.innerHTML = '';
  ranking.forEach((cond, index) => {
    const posicao = index + 1;
    let badgePosicao = `<span class="font-mono font-bold text-slate-400">#${posicao}</span>`;
    if (posicao === 1) badgePosicao = `<span class="text-base" title="1º Lugar">🥇</span>`;
    if (posicao === 2) badgePosicao = `<span class="text-base" title="2º Lugar">🥈</span>`;
    if (posicao === 3) badgePosicao = `<span class="text-base" title="3º Lugar">🥉</span>`;

    const scoreReferencia = cond.scoreMes !== null ? cond.scoreMes : cond.scoreTotal;
    let badgeClassificacao = '';
    if (scoreReferencia >= 95) {
      badgeClassificacao = `<span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-950 border border-emerald-500/50 text-emerald-300">EXCELENTE</span>`;
    } else if (scoreReferencia >= 85) {
      badgeClassificacao = `<span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-teal-950 border border-teal-500/50 text-teal-300">EFICIENTE</span>`;
    } else if (scoreReferencia >= 70) {
      badgeClassificacao = `<span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-950 border border-amber-500/50 text-amber-300">REGULAR</span>`;
    } else {
      badgeClassificacao = `<span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-rose-950 border border-rose-500/50 text-rose-300">ALTO CONSUMO</span>`;
    }

    const tr = document.createElement('tr');
    tr.className = "hover:bg-emerald-950/20 transition";
    tr.innerHTML = `
      <td class="py-2.5 px-3 text-center">${badgePosicao}</td>
      <td class="py-2.5 px-3 font-semibold text-white truncate max-w-[180px]" title="${cond.responsavelOriginal}">
        ${cond.nomeExibicao}
      </td>
      <td class="py-2.5 px-3 text-center font-mono text-slate-300">
        <span class="text-emerald-400 font-bold">${cond.rotasMes}</span> / <span class="text-slate-400">${cond.rotasGerais}</span>
      </td>
      <td class="py-2.5 px-3 text-center font-mono text-emerald-400 font-bold">
        ${cond.mediaKmL > 0 ? cond.mediaKmL + ' km/L' : '-'}
      </td>
      <td class="py-2.5 px-3 text-center font-mono font-black text-emerald-300 bg-emerald-950/30">
        ${cond.scoreMes !== null ? cond.scoreMes + ' pts' : '<span class="text-slate-500 text-[10px] font-normal">Sem rotas</span>'}
      </td>
      <td class="py-2.5 px-3 text-center font-mono font-black text-amber-300">
        ${cond.scoreTotal} pts
      </td>
      <td class="py-2.5 px-3 text-right">${badgeClassificacao}</td>
    `;
    tbody.appendChild(tr);
  });
}

function abrirModalTrocarSenha() {
  document.getElementById('modal-trocar-senha')?.classList.remove('hidden');
}

function fecharModalTrocarSenha() {
  document.getElementById('modal-trocar-senha')?.classList.add('hidden');
  document.getElementById('senha-atual-usuario').value = '';
  document.getElementById('senha-nova-usuario').value = '';
  document.getElementById('senha-confirma-usuario').value = '';
}

async function handleAlterarMinhaSenha(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-salvar-senha');
  const sessao = JSON.parse(localStorage.getItem('arvo_usuario_logado') || localStorage.getItem('arvo_mobile_user'));

  if (!sessao || !sessao.email) {
    alert("Sessão inválida. Faça login novamente.");
    window.location.href = "login.html";
    return;
  }

  const senhaAtual = document.getElementById('senha-atual-usuario').value.trim();
  const senhaNova = document.getElementById('senha-nova-usuario').value.trim();
  const senhaConfirma = document.getElementById('senha-confirma-usuario').value.trim();

  if (senhaNova !== senhaConfirma) {
    alert("⚠️ A confirmação da nova senha não confere.");
    return;
  }

  btn.disabled = true;
  btn.innerHTML = `<i class="ph-bold ph-spinner animate-spin"></i> Gravando...`;

  try {
    const { data: usuario, error: erroBusca } = await db
      .from('usuarios')
      .select('id, senha')
      .eq('email', sessao.email.toLowerCase().trim())
      .single();

    if (erroBusca || !usuario) throw new Error("Usuário não encontrado.");
    if (String(usuario.senha).trim() !== senhaAtual) {
      throw new Error("Senha atual incorreta.");
    }

    const { error: erroUpdate } = await db
      .from('usuarios')
      .update({ senha: senhaNova })
      .eq('id', usuario.id);

    if (erroUpdate) throw erroUpdate;

    fecharModalTrocarSenha();
    alert("✅ Senha alterada com sucesso!");
  } catch (err) {
    alert("Erro: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = `Salvar`;
  }
}

function renderAll() {
  renderFleetGrid();
  renderDashboardKPIs();
  renderSelectVeiculosInicio();
  renderSelectRotasFim();
  renderHistorico();
  renderTabelaVeiculosCad();
  renderTabelaUsuariosCad();
  popularSelectManutencaoAba();
  renderRankingEcoDriving();
}

function renderDashboardKPIs() {
  const elTotal = document.getElementById('kpi-total-veiculos');
  const elEmRota = document.getElementById('kpi-em-rota');
  const elDisp = document.getElementById('kpi-disponiveis');
  const elAnom = document.getElementById('kpi-anomalias');

  if (elTotal) elTotal.innerText = veiculos.length;
  if (elEmRota) elEmRota.innerText = veiculos.filter(v => v.status === 'Em Uso').length;
  if (elDisp) elDisp.innerText = veiculos.filter(v => v.status === 'Disponivel').length;
  if (elAnom) elAnom.innerText = veiculos.filter(v => v.anomalias && v.anomalias.trim() !== '').length;
}

function renderFleetGrid() {
  const container = document.getElementById('fleetGrid');
  if (!container) return;
  container.innerHTML = '';

  const rawSessao = localStorage.getItem('arvo_usuario_logado') || localStorage.getItem('arvo_mobile_user');
  let user = (typeof usuarios !== 'undefined' && usuarios && typeof currentUserIndex !== 'undefined' && usuarios[currentUserIndex])
    ? usuarios[currentUserIndex]
    : null;

  if (!user && rawSessao) {
    try { user = JSON.parse(rawSessao); } catch (e) { user = { email: rawSessao }; }
  }

  (veiculos || []).filter(v => {
    if (v.status === 'Fora de Uso') return false;
    return veiculoVisivelParaUsuario(v, user);
  }).forEach(v => {
    const isEmUso = v.status === 'Em Uso';
    const isManutencao = v.status === 'Em Manutenção';
    const idAcao = v.id || v.uuid_veiculos || v.placa;

    const kmAtual = Number(v.km_atual || 0);
    const kmUltimaRevisao = Number(v.km_ultima_revisao || 0);
    const intervaloRevisao = Number(v.km_intervalo_revisao || 10000);
    const kmProximaRevisao = kmUltimaRevisao + intervaloRevisao;
    const kmRestantesRevisao = kmProximaRevisao - kmAtual;

    let badgeManutencaoHTML = '';
    if (kmRestantesRevisao <= 0) {
      badgeManutencaoHTML = `
        <span class="inline-flex items-center gap-1 bg-rose-950/80 border border-rose-500/60 text-rose-300 text-[9px] font-black px-2 py-0.5 rounded-full animate-pulse shadow-sm" title="Ciclo de revisão excedido em ${Math.abs(kmRestantesRevisao)} km">
          <i class="ph-bold ph-warning-octagon"></i> REVISÃO VENCIDA (${Math.abs(kmRestantesRevisao)} km)
        </span>
      `;
    } else if (kmRestantesRevisao <= 500) {
      badgeManutencaoHTML = `
        <span class="inline-flex items-center gap-1 bg-amber-950/80 border border-amber-500/60 text-amber-300 text-[9px] font-black px-2 py-0.5 rounded-full shadow-sm" title="Revisão preventiva próxima">
          <i class="ph-bold ph-wrench"></i> REVISÃO EM ${kmRestantesRevisao} km
        </span>
      `;
    }

    const rotaAtiva = isEmUso ? (rotas || []).find(r => {
      const rPlaca = (r.placa || '').trim().toUpperCase();
      const rVeic = (r.veiculo_id ? String(r.veiculo_id) : '').trim().toUpperCase();
      const vPlaca = (v.placa || '').trim().toUpperCase();
      const vNome = (v.nome_frota || v.id || '').trim().toUpperCase();
      return ((vPlaca && (rPlaca === vPlaca || rVeic === vPlaca)) || (vNome && rVeic === vNome)) && r.status === 'Em Uso';
    }) : null;

    const cardWrapper = document.createElement('div');
    cardWrapper.innerHTML = montarCardVeiculoHTML(v, {
      rotaAtiva: rotaAtiva,
      exibirTimer: isEmUso,
      badgeManutencao: badgeManutencaoHTML,
      kmRestantesRevisao: kmRestantesRevisao,
      acaoBotao: isEmUso ? {
        texto: 'Encerrar Rota &rarr;',
        cor: 'bg-[#d97706] hover:bg-[#b45309]',
        onclick: `abrirFinalizacaoDireta('${idAcao}')`
      } : (isManutencao ? null : {
        texto: 'Iniciar Rota &rarr;',
        cor: (v.tipo_frota || '').toUpperCase() === 'EXTERNO'
          ? 'bg-white hover:bg-slate-100 text-slate-900 shadow-md'
          : 'bg-[#15803d] hover:bg-[#166534] text-white',
        onclick: `abrirInicioDireto('${idAcao}')`
      })
    });

    if (badgeManutencaoHTML && cardWrapper.firstElementChild) {
      const topoCard = cardWrapper.querySelector('.placa-mercosul') || cardWrapper.firstElementChild;
      const avisoDiv = document.createElement('div');
      avisoDiv.className = 'mt-1.5 flex items-center gap-1';
      avisoDiv.innerHTML = badgeManutencaoHTML;
      topoCard.parentNode.insertBefore(avisoDiv, topoCard.nextSibling);
    }

    container.appendChild(cardWrapper.firstElementChild);
  });
}

if (!window.timerGlobalRotasIniciado) {
  window.timerGlobalRotasIniciado = true;
  setInterval(() => {
    document.querySelectorAll('[data-timer-start]').forEach(el => {
      const dataInicio = el.getAttribute('data-timer-start');
      if (dataInicio) {
        el.innerText = formatarTempoDecorrido(dataInicio);
      }
    });
  }, 1000);
}

function renderTabelaVeiculosCad() {
  const tbody = document.getElementById('tabelaVeiculosCadastrados');
  if (!tbody) return;
  tbody.innerHTML = '';

  const podeAcoes = ehAdminMaster();

  const veiculosOrdenados = [...veiculos].sort((a, b) => {
    const aFora = a.status === 'Fora de Uso' ? 1 : 0;
    const bFora = b.status === 'Fora de Uso' ? 1 : 0;
    if (aFora !== bFora) return aFora - bFora;

    const nomeA = (a.nome_frota || a.identificador || a.placa || a.id || '').toUpperCase();
    const nomeB = (b.nome_frota || b.identificador || b.placa || b.id || '').toUpperCase();
    return nomeA.localeCompare(nomeB);
  });

  veiculosOrdenados.forEach(v => {
    const nomeCarroArvo = v.nome_frota || v.identificador || v.placa || v.id || '-';
    const isEmUso = v.status === 'Em Uso';
    const isForaUso = v.status === 'Fora de Uso';
    const isManutencao = v.status === 'Em Manutenção';
    const identificador = v.uuid_veiculos || v.id;

    const isExterno = (v.tipo_frota || '').toUpperCase() === 'EXTERNO';
    const badgeTipo = isExterno
      ? `<span class="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-indigo-100 text-indigo-700 border border-indigo-200" title="Veículo de uso esporádico / terceirizado">EXTERNO</span>`
      : `<span class="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-500 border border-slate-200">FROTA</span>`;

    let statusClass = 'bg-emerald-100 text-emerald-800';
    if (isEmUso) {
      statusClass = 'bg-amber-100 text-amber-800';
    } else if (isForaUso) {
      statusClass = 'bg-rose-100 text-rose-800';
    } else if (isManutencao) {
      statusClass = 'bg-purple-100 text-purple-800 border border-purple-200';
    }

    const tr = document.createElement('tr');
    tr.className = `hover:bg-slate-50 transition ${isForaUso ? 'opacity-60 bg-slate-50' : ''}`;

    tr.innerHTML = `
      <td class="py-3 px-3 font-extrabold text-slate-900">${nomeCarroArvo}</td>
      <td class="py-3 px-3">${v.marca || '-'}</td>
      <td class="py-3 px-3 font-mono font-bold text-slate-700">
        ${v.placa || '-'} ${badgeTipo}
      </td>      
      <td class="py-3 px-3 text-center font-mono">${v.tanque || 0} L</td>
      <td class="py-3 px-3 text-center font-mono">${v.consumo_min || 0} ~ ${v.consumo_max || 0}</td>
      <td class="py-3 px-3 text-right font-mono font-bold text-brand-700">${Number(v.km_atual || 0).toLocaleString('pt-BR')} km</td>
      <td class="py-3 px-3 text-center">
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${statusClass}">
          ${v.status || 'Disponivel'}
        </span>
      </td>
      <td class="py-3 px-3 text-center">
        ${podeAcoes ? `
          <div class="flex items-center justify-center gap-2">
            <button onclick="abrirModalEditVeiculo('${identificador}')" title="Editar Veículo" class="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition">
              <i class="ph-bold ph-pencil-simple text-sm"></i>
            </button>
            <button onclick="handleApagarVeiculo('${identificador}')" title="Apagar Veículo" class="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition">
              <i class="ph-bold ph-trash text-sm"></i>
            </button>
          </div>
        ` : `<span class="text-xs text-slate-400">Somente Leitura</span>`}
      </td>
    `;
    tbody.appendChild(tr);
  });

  const b = document.getElementById('badge-total-carros');
  if (b) b.innerText = `${veiculos.length} carros`;
}

function renderTabelaUsuariosCad() {
  const tbody = document.getElementById('tabelaUsuariosCadastrados');
  if (!tbody) return;
  tbody.innerHTML = '';

  const podeAcoes = ehAdminMaster();

  const usuariosVisiveis = usuarios.filter(u =>
    (u.email || '').toLowerCase().trim() !== DEV_ADMIN_EMAIL.toLowerCase()
  );

  usuariosVisiveis.forEach(u => {
    const ehAdmin = (u.email || '').toLowerCase().trim() === ADMIN_EMAIL.toLowerCase().trim();
    const cnhValida = ehAdmin || validarNumeroCNH(u.cnh);

    let badgeStatus;
    if (!cnhValida) {
      badgeStatus = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">CNH Inválida</span>`;
    } else if (u.status === 'Inativo') {
      badgeStatus = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">Inativo</span>`;
    } else {
      badgeStatus = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Ativo</span>`;
    }

    const tr = document.createElement('tr');
    tr.className = "hover:bg-slate-50 transition";
    tr.innerHTML = `
      <td class="py-3 px-4 font-bold text-slate-800">${u.nome}</td>
      <td class="py-3 px-4 text-slate-600">${u.email}</td>
      <td class="py-3 px-4 font-mono font-semibold ${cnhValida ? 'text-brand-700' : 'text-rose-600 font-bold'}">${u.cnh || '-'}</td>
      <td class="py-3 px-4 text-center">${badgeStatus}</td>
      <td class="py-3 px-4 text-center">
        ${podeAcoes ? `
          <div class="flex items-center justify-center gap-2">
            <button onclick="abrirModalEditUsuario('${u.id}')" title="Editar Usuário" class="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition">
              <i class="ph-bold ph-pencil-simple text-sm"></i>
            </button>
            <button onclick="handleApagarUsuario('${u.id}', '${u.nome}')" title="Apagar Usuário" class="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition">
              <i class="ph-bold ph-trash text-sm"></i>
            </button>
          </div>
        ` : `<span class="text-xs text-slate-400">Somente Leitura</span>`}
      </td>
    `;
    tbody.appendChild(tr);
  });

  const b = document.getElementById('badge-total-users');
  if (b) b.innerText = `${usuariosVisiveis.length} condutores`;
}

function renderSelectVeiculosInicio() {
  const select = document.getElementById('form-inicio-veiculo');
  if (!select) return;
  select.innerHTML = '<option value="">Selecione um veículo...</option>';

  const user = (usuarios && usuarios[currentUserIndex]) ? usuarios[currentUserIndex] : null;

  (veiculos || []).filter(v => v.status === 'Disponivel').forEach(v => {
    const isExterno = (v.tipo_frota || '').toUpperCase() === 'EXTERNO';
    const autorizado = (v.motorista_autorizado || '').toLowerCase().trim();
    const userEmail = (user?.email || '').toLowerCase().trim();
    const ehAdmin = userEmail === ADMIN_EMAIL.toLowerCase().trim();

    if (isExterno && autorizado && autorizado !== userEmail && !ehAdmin) return;

    const nomeAmigavel = v.nome_frota || v.identificador || v.id;
    const ultimasRotas = (typeof rotas !== 'undefined' && Array.isArray(rotas) ? rotas : [])
      .filter(r => {
        const bateuCarro = (v.placa && String(r.placa) === String(v.placa)) ||
          String(r.veiculo_id) === String(v.id) ||
          String(r.veiculo_id) === String(v.nome_frota) ||
          String(r.uuid_veiculos) === String(v.uuid_veiculos);
        return bateuCarro && r.status === 'Concluida' && r.km_retorno;
      })
      .sort((a, b) => new Date(b.data_retorno || b.data_saida) - new Date(a.data_retorno || a.data_saida));

    const kmExibicao = (ultimasRotas.length > 0 && Number(ultimasRotas[0].km_retorno) > 0)
      ? Number(ultimasRotas[0].km_retorno)
      : Number(v.km_atual || 0);

    select.innerHTML += `<option value="${v.id}">${v.placa} - ${nomeAmigavel} (${kmExibicao.toLocaleString('pt-BR')} km)</option>`;
  });
}

function atualizarKmInicialPreenchido() {
  const vId = document.getElementById('form-inicio-veiculo')?.value;
  const v = (veiculos || []).find(item =>
    String(item.id) === String(vId) ||
    String(item.uuid_veiculos) === String(vId) ||
    String(item.placa) === String(vId) ||
    String(item.nome_frota) === String(vId)
  );

  const inputKm = document.getElementById('form-inicio-km') || document.getElementById('m-inicio-km');
  if (!inputKm) return;

  if (v) {
    const ultimasRotasCarro = (typeof rotas !== 'undefined' && Array.isArray(rotas) ? rotas : [])
      .filter(r => {
        const bateuCarro = (v.placa && String(r.placa) === String(v.placa)) ||
          String(r.veiculo_id) === String(v.id) ||
          String(r.veiculo_id) === String(v.nome_frota) ||
          String(r.uuid_veiculos) === String(v.uuid_veiculos);
        return bateuCarro && r.status === 'Concluida' && r.km_retorno;
      })
      .sort((a, b) => new Date(b.data_retorno || b.data_saida) - new Date(a.data_retorno || a.data_saida));

    const ultimaRota = ultimasRotasCarro[0];
    const kmSincronizado = (ultimaRota && Number(ultimaRota.km_retorno) > 0) ? Number(ultimaRota.km_retorno) : Number(v.km_atual || 0);

    inputKm.value = kmSincronizado;

    const isExterno = (v.tipo_frota || '').toUpperCase() === 'EXTERNO';
    if (isExterno) {
      inputKm.readOnly = false;
      inputKm.classList.remove('bg-slate-100');
      inputKm.classList.add('bg-white', 'border-indigo-300', 'focus:ring-2', 'focus:ring-indigo-500');
    } else {
      inputKm.readOnly = true;
      inputKm.classList.remove('bg-white', 'border-indigo-300', 'focus:ring-2', 'focus:ring-indigo-500');
      inputKm.classList.add('bg-slate-100');
    }
  } else {
    inputKm.value = '';
    inputKm.readOnly = true;
  }
}

function abrirInicioDireto(vId) {
  setModule('operacao');
  setSubTab('operacao', 'saida');
  const select = document.getElementById('form-inicio-veiculo');
  if (select) {
    select.value = vId;
    atualizarKmInicialPreenchido();
    renderPreviewCardSaida();
  }
}

function renderSelectRotasFim() {
  const select = document.getElementById('form-fim-rota-select');
  if (!select) return;
  select.innerHTML = '<option value="">Selecione uma viagem em trânsito...</option>';
  rotas.filter(r => r.status === 'Em Uso').forEach(r => {
    const veic = veiculos.find(v =>
      String(v.id) === String(r.veiculo_id) ||
      String(v.uuid_veiculos) === String(r.veiculo_id) ||
      String(v.nome_frota) === String(r.veiculo_id)
    );
    const nomeExibicao = r.nome_frota || (veic ? (veic.nome_frota || veic.identificador || veic.id) : r.veiculo_id);
    select.innerHTML += `<option value="${r.id}">${r.id} | ${nomeExibicao} (${obterNomeMotoristaFormatado(r.responsavel)})</option>`;
  });
}

function selecionarRotaFim() {
  const rotaId = document.getElementById('form-fim-rota-select')?.value;
  const rota = rotas.find(r => String(r.id) === String(rotaId));
  const detalhes = document.getElementById('fim-detalhes-viagem');

  if (rota) {
    const v = veiculos.find(item =>
      String(item.id) === String(rota.veiculo_id) ||
      String(item.uuid_veiculos) === String(rota.veiculo_id) ||
      String(item.nome_frota) === String(rota.veiculo_id)
    ) || {};

    const nomeExibicao = rota.nome_frota || v.nome_frota || v.identificador || rota.veiculo_id;
    const consMin = Number(v.consumo_min) || 10;
    const consMax = Number(v.consumo_max) || 14;
    const medConsumo = ((consMin + consMax) / 2).toFixed(1);

    const infoCar = document.getElementById('fim-info-veiculo');
    if (infoCar) infoCar.innerText = `${nomeExibicao} [${v.placa || 'Sem Placa'}]`;

    const infoUser = document.getElementById('fim-info-Usuario') || document.getElementById('fim-info-condutor');
    if (infoUser) infoUser.innerText = obterNomeMotoristaFormatado(rota.responsavel);

    const infoKm = document.getElementById('fim-info-kmsaida');
    if (infoKm) infoKm.innerText = `${Number(rota.km_saida).toLocaleString('pt-BR')} km`;

    const infoConsumo = document.getElementById('fim-info-consumo-est');
    if (infoConsumo) infoConsumo.innerText = `Média de ${medConsumo} km/L`;

    if (detalhes) detalhes.classList.remove('hidden');

    const inputKm = document.getElementById('form-fim-km');
    if (inputKm) {
      inputKm.min = rota.km_saida;
      inputKm.value = rota.km_saida;
    }
    calcularKmPercorrido();
  } else {
    if (detalhes) detalhes.classList.add('hidden');
  }
}

function abrirFinalizacaoDireta(identificador) {
  const rota = rotas.find(r =>
    (String(r.id) === String(identificador) ||
      String(r.veiculo_id) === String(identificador) ||
      String(r.nome_frota) === String(identificador)) &&
    r.status === 'Em Uso'
  );

  if (rota) {
    setModule('operacao');
    setSubTab('operacao', 'retorno');
    const select = document.getElementById('form-fim-rota-select');
    if (select) {
      select.value = rota.id;
      selecionarRotaFim();
      renderPreviewCardRetorno();
    }
  }
}

function calcularKmPercorrido() {
  const rotaId = document.getElementById('form-fim-rota-select')?.value;
  const rota = rotas.find(r => String(r.id) === String(rotaId));
  const kmFinal = parseFloat(document.getElementById('form-fim-km')?.value);
  const feedback = document.getElementById('km-calc-feedback');

  if (!rota || isNaN(kmFinal) || !feedback) return;

  if (kmFinal < Number(rota.km_saida)) {
    feedback.innerText = `Erro: KM Final (${kmFinal}) menor que Saída (${rota.km_saida})!`;
    feedback.className = "text-[11px] text-rose-600 font-bold mt-1 block";
  } else {
    const delta = kmFinal - Number(rota.km_saida);
    const v = veiculos.find(item =>
      String(item.id) === String(rota.veiculo_id) ||
      String(item.uuid_veiculos) === String(rota.veiculo_id) ||
      String(item.nome_frota) === String(rota.veiculo_id)
    ) || {};
    const medConsumo = ((Number(v.consumo_min || 10) + Number(v.consumo_max || 14)) / 2);
    const litrosEst = (delta / medConsumo).toFixed(1);
    feedback.innerText = `Distância apurada: ${delta} km (Consumo est.: ~${litrosEst} L)`;
    feedback.className = "text-[11px] text-emerald-700 font-bold mt-1 block";
  }
}

function toggleAnomaliaInput(show) {
  const box = document.getElementById('box-anomalia');
  if (box) {
    if (show) box.classList.remove('hidden');
    else box.classList.add('hidden');
  }
}

// =========================================================================
// TABELA DE HISTÓRICO DE ROTAS
// =========================================================================
function renderHistorico() {
  const tbody = document.getElementById('tabelaHistorico');
  if (!tbody) return;
  tbody.innerHTML = '';

  const listaRotas = Array.isArray(rotas) ? rotas : [];

  const rotaEstaAberta = (r) => {
    const s = String(r.status || '').toUpperCase().trim();
    return s === 'EM USO' || s.includes('USO') || s.includes('ROTA') || !r.data_retorno;
  };

  const rotasAbertas = listaRotas
    .filter(rotaEstaAberta)
    .sort((a, b) => new Date(b.data_saida || b.created_at) - new Date(a.data_saida || a.created_at));

  const ultimasConcluidas = listaRotas
    .filter(r => !rotaEstaAberta(r))
    .sort((a, b) => new Date(b.data_retorno || b.data_saida || b.created_at) - new Date(a.data_retorno || a.data_saida || a.created_at));

  const rotasExibicao = [...rotasAbertas, ...ultimasConcluidas];

  if (rotasExibicao.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="py-8 text-center text-slate-400 font-medium">Nenhuma rota registrada no momento.</td>
      </tr>
    `;
    return;
  }

  rotasExibicao.forEach(r => {
    const isEmUso = rotaEstaAberta(r);

    const condutorNome = typeof obterNomeMotoristaFormatado === 'function'
      ? obterNomeMotoristaFormatado(r.responsavel)
      : (r.responsavel_nome || (r.responsavel ? r.responsavel.split('@')[0] : 'Condutor'));

    let blocoTempoHTML = '';
    if (isEmUso) {
      const diffMs = Math.max(0, new Date().getTime() - new Date(r.data_saida || r.created_at).getTime());
      const tempoDecorrido = formatarTempoSegundos(diffMs / 1000);
      blocoTempoHTML = `
        <span class="text-[9.5px] font-mono font-bold text-amber-700 bg-amber-50 px-1 py-0.5 rounded border border-amber-200 block text-center truncate">
          ⏳ ${tempoDecorrido}
        </span>
      `;
    } else {
      let segMov = Number(r.tempo_movimento_segundos || 0);
      let segPar = Number(r.tempo_parado_segundos || 0);

      if (segMov === 0 && segPar === 0) {
        const kmPercorrido = Number(r.km_total || 0);
        let duracaoTotalSeg = 0;

        if (r.data_saida && r.data_retorno) {
          duracaoTotalSeg = Math.max(0, (new Date(r.data_retorno).getTime() - new Date(r.data_saida).getTime()) / 1000);
        }

        if (duracaoTotalSeg <= 60 && kmPercorrido > 0) {
          segMov = Math.round(kmPercorrido * 80);
          segPar = Math.round(segMov * 0.15);
        } else if (kmPercorrido > 0) {
          const segPorKm = 100;
          const tempoEstimadoMovimento = Math.round(kmPercorrido * segPorKm);
          segMov = Math.min(duracaoTotalSeg, tempoEstimadoMovimento);
          segPar = Math.max(0, duracaoTotalSeg - segMov);
        } else {
          segMov = 0;
          segPar = duracaoTotalSeg;
        }
      }

      blocoTempoHTML = `
        <div class="flex flex-col gap-0.5 text-[9px] font-mono leading-tight">
          <div class="bg-emerald-50 text-emerald-800 px-1 py-0.5 rounded flex justify-between">
            <span class="font-bold">Rod:</span><span>${formatarTempoSegundos(segMov)}</span>
          </div>
          <div class="bg-amber-50 text-amber-800 px-1 py-0.5 rounded flex justify-between">
            <span class="font-bold">Par:</span><span>${formatarTempoSegundos(segPar)}</span>
          </div>
        </div>
      `;
    }

    const tr = document.createElement('tr');
    tr.id = `tr-rota-${r.id}`;
    tr.className = `hover:bg-slate-50 transition cursor-pointer ${isEmUso ? 'bg-amber-50/40 font-semibold' : ''}`;
    tr.onclick = () => {
      if (typeof plotarRotaNoMapa === 'function') plotarRotaNoMapa(r.id);
    };

    tr.innerHTML = `
      <td class="py-2 px-1.5 font-mono font-bold text-slate-500 text-center">${r.id}</td>
      <td class="py-2 px-1.5 truncate" title="${r.veiculo_id}">
        <span class="font-bold text-slate-900 block truncate">${r.veiculo_id || '-'}</span>
        <span class="text-[9px] text-slate-400 font-mono block">${r.placa || ''}</span>
      </td>
      <td class="py-2 px-1.5 text-slate-800 font-semibold truncate" title="${condutorNome}">
        ${condutorNome}
      </td>
      <td class="py-2 px-1.5">
        <div class="text-[10px] leading-tight truncate">
          <span class="text-slate-500">${r.origem || 'Base'}</span> &rarr; 
          <span class="font-bold text-slate-800">${r.destino || (isEmUso ? 'Em trânsito' : '-')}</span>
        </div>
        <span class="text-[8.5px] text-slate-400 font-mono block">
          ${r.data_saida ? new Date(r.data_saida).toLocaleDateString('pt-BR') : ''}
        </span>
      </td>
      <td class="py-2 px-1.5 truncate">
        <span class="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded text-[9.5px] border border-slate-200 block truncate" title="${r.finalidade || 'Demandas'}">
          ${r.finalidade || 'Demandas'}
        </span>
      </td>
      <td class="py-2 px-1.5 text-center">
        ${blocoTempoHTML}
      </td>
      <td class="py-2 px-1.5 text-center">
        <span class="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider block truncate ${isEmUso
        ? 'bg-amber-100 text-amber-800 border border-amber-300'
        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
      }">
          ${isEmUso ? 'Em Uso' : (r.km_total ? `${r.km_total}km` : 'OK')}
        </span>
      </td>
    `;
    tbody.appendChild(tr);
  });

  if (rotasExibicao.length > 0 && typeof plotarRotaNoMapa === 'function') {
    plotarRotaNoMapa(rotasExibicao[0].id);
  }
}

function filtrarHistorico() {
  const q = document.getElementById('filtro-rotas')?.value.toLowerCase() || '';
  document.querySelectorAll('#tabelaHistorico tr').forEach(row => {
    row.style.display = row.innerText.toLowerCase().includes(q) ? '' : 'none';
  });
}

// =========================================================================
// 9. ALERTAS DE ROTAS (> 12H)
// =========================================================================
async function solicitarPermissaoNotificacoes() {
  if ("Notification" in window && Notification.permission === "default") {
    await Notification.requestPermission();
  }
}

function dispararNotificacaoNativa(titulo, corpo) {
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(titulo, {
        body: corpo,
        icon: "/imagens/logo3d192.png",
        badge: "/imagens/logo3d192.png"
      });
    } catch (e) { }
  }
}

function exibirPopUpAlerta(rota, horasAbertas) {
  const modalId = `modal-alerta-${rota.id}`;
  if (document.getElementById(modalId)) return;

  const rawSessao = localStorage.getItem('arvo_usuario_logado') || localStorage.getItem('arvo_mobile_user');
  let emailUsuario = '';
  let nomeUsuario = '';

  if (rawSessao) {
    try {
      const parsed = JSON.parse(rawSessao);
      emailUsuario = (parsed.email || '').toLowerCase().trim();
      nomeUsuario = (parsed.nome || '').toLowerCase().trim();
    } catch (e) {
      emailUsuario = String(rawSessao).toLowerCase().trim();
    }
  }

  const responsavelRota = String(rota.responsavel || '').toLowerCase().trim();
  const podeFinalizar = ehGestorOuAdmin() || (emailUsuario === responsavelRota) || (nomeUsuario && responsavelRota.includes(nomeUsuario));

  const veic = (typeof veiculos !== 'undefined' ? veiculos : []).find(v =>
    String(v.id) === String(rota.veiculo_id) ||
    String(v.uuid_veiculos) === String(rota.veiculo_id) ||
    String(v.nome_frota) === String(rota.veiculo_id) ||
    String(v.placa) === String(rota.veiculo_id)
  );

  const nomeCarro = rota.nome_frota || (veic ? (veic.nome_frota || veic.id) : rota.veiculo_id) || 'Veículo';
  const placaCarro = (veic && veic.placa) ? ` [${veic.placa}]` : (rota.placa ? ` [${rota.placa}]` : '');

  const popUp = document.createElement('div');
  popUp.id = modalId;
  popUp.className = "fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in";
  popUp.innerHTML = `
    <div class="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-rose-100 text-center space-y-4">
      <div class="w-14 h-14 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto text-2xl shadow-inner">
        <i class="ph-bold ph-warning-circle"></i>
      </div>
      <div>
        <h3 class="text-base font-black text-slate-900">Atenção: Rota Pendente!</h3>
        <p class="text-xs text-slate-500 mt-1">
          A rota <b class="text-slate-800">#${rota.id}</b> com o veículo <b class="text-slate-800">${nomeCarro}${placaCarro}</b> (Condutor: <b>${obterNomeMotoristaFormatado(rota.responsavel)}</b>) está aberta há mais de <span class="text-rose-600 font-bold">${Math.floor(horasAbertas)} horas</span>.
        </p>
      </div>
      <div class="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-800 font-medium text-left">
        ${podeFinalizar
      ? "Por favor, finalize o check-in e registre o KM final para evitar inconsistências no fechamento."
      : "Esta rota está aberta há mais de 12 horas. Apenas o condutor responsável ou a administração podem encerrá-la."}
      </div>
      <div class="modal-alerta-actions">
        ${podeFinalizar ? `
          <button onclick="document.getElementById('${modalId}').remove()" class="btn-alerta-lembrar">
            Lembrar Depois
          </button>
          <button onclick="document.getElementById('${modalId}').remove(); abrirFinalizacaoDireta('${rota.id || rota.veiculo_id}');" class="btn-alerta-finalizar">
            Finalizar Agora
          </button>
        ` : `
          <button onclick="document.getElementById('${modalId}').remove()" class="btn-alerta-fechar">
            Fechar
          </button>
        `}
      </div>
    </div>
  `;
  document.body.appendChild(popUp);
}

async function verificarRotasExcedidas12h() {
  try {
    const rawSessao = localStorage.getItem('arvo_usuario_logado') || localStorage.getItem('arvo_mobile_user');
    if (!rawSessao) return;

    const { data: rotasAtivas, error } = await db.from('rotas').select('*').eq('status', 'Em Uso');
    if (error || !rotasAtivas) return;

    const agora = new Date().getTime();

    rotasAtivas.forEach(rota => {
      const dataRef = rota.data_saida || rota.created_at;
      if (!dataRef) return;

      const dataSaida = new Date(dataRef).getTime();
      if (isNaN(dataSaida)) return;

      const diferencaHoras = (agora - dataSaida) / (1000 * 60 * 60);

      if (diferencaHoras >= 12) {
        exibirPopUpAlerta(rota, diferencaHoras);
        dispararNotificacaoNativa(
          "⚠️ ARVO - Rota Excedida",
          `A rota #${rota.id} (${rota.veiculo_id}) está aberta há ${Math.floor(diferencaHoras)}h por ${obterNomeMotoristaFormatado(rota.responsavel)}.`
        );
      }
    });
  } catch (err) { }
}

// =========================================================================
// AUTO-PREENCHIMENTO DE DADOS TÉCNICOS VIA MODELO DE REFERÊNCIA
// =========================================================================
async function carregarModelosReferencia() {
  try {
    const { data, error } = await db
      .from('modelos_referencia')
      .select('*')
      .order('marca', { ascending: true })
      .order('modelo', { ascending: true });

    if (error) throw error;
    listaModelosReferencia = data || [];

    const popularSelect = (selectId) => {
      const el = document.getElementById(selectId);
      if (!el) return;
      el.innerHTML = '<option value="">-- Selecione o Modelo Base --</option>';
      listaModelosReferencia.forEach(m => {
        el.innerHTML += `<option value="${m.id}">${m.marca} ${m.modelo} (${m.ano_modelo || '2024'})</option>`;
      });
    };

    popularSelect('cad-v-referencia');
    popularSelect('edit-v-referencia');
  } catch (err) {
    console.error("Erro ao carregar modelos_referencia:", err);
  }
}

function aoSelecionarModeloReferencia(origem = 'cad') {
  const refSelect = document.getElementById(`${origem}-v-referencia`);
  const refId = refSelect?.value;

  if (!refId) return;

  const modeloEncontrado = (typeof listaModelosReferencia !== 'undefined' ? listaModelosReferencia : [])
    .find(m => String(m.id) === String(refId));

  if (!modeloEncontrado) return;

  const preencherCampo = (sufixo, valor) => {
    const input = document.getElementById(`${origem}-v-${sufixo}`);
    if (input) {
      input.value = (valor !== null && valor !== undefined) ? valor : '';
    }
  };

  preencherCampo('marca', `${modeloEncontrado.marca || ''} ${modeloEncontrado.modelo || ''}`.trim());
  preencherCampo('ano', modeloEncontrado.ano_modelo || 2024);
  preencherCampo('tanque', modeloEncontrado.tanque_litros || 47);

  preencherCampo('gas-urb', modeloEncontrado.consumo_gasolina_urbano || '');
  preencherCampo('gas-rod', modeloEncontrado.consumo_gasolina_rodoviario || '');
  preencherCampo('eta-urb', modeloEncontrado.consumo_etanol_urbano || '');
  preencherCampo('eta-rod', modeloEncontrado.consumo_etanol_rodoviario || '');

  const piorConsumo = modeloEncontrado.consumo_etanol_urbano || modeloEncontrado.consumo_gasolina_urbano || 10;
  const melhorConsumo = modeloEncontrado.consumo_gasolina_rodoviario || 14;
  preencherCampo('consumomin', piorConsumo);
  preencherCampo('consumomax', melhorConsumo);
}

// =========================================================================
// GESTÃO E RENDERIZAÇÃO DE AUDITORIA & DESVIOS
// =========================================================================
function abrirModalAuditoria() {
  const modal = document.getElementById('modal-auditoria');
  if (modal) modal.classList.remove('hidden');
  carregarListaAuditoriaModal();
}

function fecharModalAuditoria() {
  const modal = document.getElementById('modal-auditoria');
  if (modal) modal.classList.add('hidden');
}

function carregarListaAuditoriaModal() {
  const tbody = document.getElementById('grid-alertas-auditoria');
  if (!tbody) return;

  const lista = (typeof auditorias !== 'undefined' && Array.isArray(auditorias)) ? auditorias : [];

  if (lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400">Nenhum registro de auditoria cadastrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = '';
  lista.forEach(a => {
    const tr = document.createElement('tr');
    tr.className = "hover:bg-rose-950/20 transition";

    const isPendente = a.status_resolucao === 'PENDENTE';
    const badgeStatus = isPendente
      ? `<span class="px-2 py-0.5 rounded-full text-[9px] font-black bg-rose-950 border border-rose-500/50 text-rose-300 animate-pulse">PENDENTE</span>`
      : `<span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-950 border border-emerald-500/50 text-emerald-300">RESOLVIDO</span>`;

    tr.innerHTML = `
      <td class="py-2.5 px-3 font-mono text-[11px] text-slate-300">${formatarDataHora(a.data_hora)}</td>
      <td class="py-2.5 px-3 font-bold text-white">${a.placa || a.veiculo_id || '-'}</td>
      <td class="py-2.5 px-3 font-black text-rose-400 text-[10px]">${a.tipo_alerta || 'ANOMALIA'}</td>
      <td class="py-2.5 px-3 text-slate-300">${obterNomeMotoristaFormatado(a.responsavel)}</td>
      <td class="py-2.5 px-3 text-slate-200 text-xs">${a.detalhes || '-'}</td>
      <td class="py-2.5 px-3 text-center">${badgeStatus}</td>
      <td class="py-2.5 px-3 text-center">
        ${isPendente && ehGestorOuAdmin() ? `
          <button onclick="resolverAlertaAuditoria(${a.id})" class="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-lg text-[10px] transition">
            Resolver
          </button>
        ` : `<span class="text-[10px] text-slate-500">-</span>`}
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function resolverAlertaAuditoria(alertaId) {
  try {
    const { error } = await db.from('auditoria_alertas').update({ status_resolucao: 'RESOLVIDO' }).eq('id', alertaId);
    if (error) throw error;

    const alertaItem = auditorias.find(a => String(a.id) === String(alertaId));
    if (alertaItem) alertaItem.status_resolucao = 'RESOLVIDO';

    carregarListaAuditoriaModal();
    renderRankingEcoDriving();
    alert("✅ Apontamento de auditoria marcado como resolvido!");
  } catch (err) {
    alert("Erro ao resolver apontamento: " + err.message);
  }
}

function previewImagemManutencao(e) {
  const file = e.target.files[0];
  const preview = document.getElementById('img-preview-manut');
  const placeholder = document.getElementById('box-preview-placeholder-manut');

  if (file) {
    const reader = new FileReader();
    reader.onload = function (evt) {
      if (preview) {
        preview.src = evt.target.result;
        preview.classList.remove('hidden');
      }
      if (placeholder) placeholder.classList.add('hidden');
    };
    reader.readAsDataURL(file);
  }
}

async function salvarConfirmacaoManutencaoAba(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const btn = document.getElementById('btn-submit-manut-aba');
  const veiculoId = document.getElementById('manut-aba-veiculo')?.value;
  const itemServico = document.getElementById('manut-aba-item')?.value;
  const kmTroca = parseFloat(document.getElementById('manut-aba-km')?.value) || 0;
  const valorTotal = parseFloat(document.getElementById('manut-aba-valor')?.value) || 0;
  const oficina = (document.getElementById('manut-aba-oficina')?.value || '').trim().toUpperCase();
  const obs = (document.getElementById('manut-aba-obs')?.value || '').trim();

  const fileInput = document.getElementById('manut-aba-foto');
  const arquivoFoto = (fileInput && fileInput.files && fileInput.files[0]) ? fileInput.files[0] : null;

  if (!veiculoId) {
    alert("Selecione um veículo.");
    return;
  }

  const veic = (veiculos || []).find(v =>
    String(v.placa) === String(veiculoId) ||
    String(v.nome_frota) === String(veiculoId) ||
    String(v.id) === String(veiculoId) ||
    String(v.uuid_veiculos) === String(veiculoId)
  );

  const placaFinal = veic?.placa || veiculoId;
  const dataHoje = new Date().toISOString().split('T')[0];

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="ph-bold ph-spinner animate-spin text-base"></i> Gravando...`;
  }

  let urlComprovanteFinal = null;

  try {
    if (arquivoFoto) {
      try {
        const fileExt = arquivoFoto.name.split('.').pop();
        const fileName = `manut_${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;

        const { error: uploadError } = await db.storage
          .from('comprovantes')
          .upload(fileName, arquivoFoto, { cacheControl: '3600', upsert: false });

        if (!uploadError) {
          const { data: publicUrlData } = db.storage
            .from('comprovantes')
            .getPublicUrl(fileName);
          urlComprovanteFinal = publicUrlData?.publicUrl || null;
        } else {
          console.warn("Aviso no upload do comprovante:", uploadError.message);
        }
      } catch (imgErr) {
        console.warn("Falha no upload da foto:", imgErr);
      }
    }

    const payload = {
      placa: placaFinal,
      item: itemServico,
      km_ultima_troca: kmTroca,
      data_ultima_troca: dataHoje,
      valor_total: valorTotal,
      oficina: oficina,
      observacoes: obs,
      url_comprovante: urlComprovanteFinal
    };

    const { error: erroManut } = await db
      .from('manutencoes_preventivas')
      .insert([payload]);

    if (erroManut) throw erroManut;

    if (veic) {
      const payloadVeic = { km_ultima_revisao: kmTroca };
      if (kmTroca > Number(veic.km_atual || 0)) {
        payloadVeic.km_atual = kmTroca;
      }
      await db.from('veiculos')
        .update(payloadVeic)
        .or(`id.eq.${veic.id},placa.eq.${placaFinal}`);
    }

    alert("✅ Manutenção registrada com sucesso!");

    document.getElementById('form-registro-manutencao-aba')?.reset();
    const imgPreview = document.getElementById('img-preview-manut');
    const placeholder = document.getElementById('box-preview-placeholder-manut');
    if (imgPreview) {
      imgPreview.src = '';
      imgPreview.classList.add('hidden');
    }
    if (placeholder) {
      placeholder.classList.remove('hidden');
    }

    await carregarTodosDadosDoBanco();
    if (typeof carregarHistoricoManutencoes === 'function') {
      await carregarHistoricoManutencoes();
    }
  } catch (err) {
    console.error("Erro ao salvar manutenção:", err);
    alert("Erro ao gravar manutenção: " + (err.message || 'Verifique sua conexão.'));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="ph-bold ph-check"></i> Registrar e Atualizar Contadores`;
    }
  }
}

async function carregarHistoricoManutencoes() {
  const tbody = document.getElementById('grid-historico-manutencoes');
  if (!tbody) return;

  try {
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400 text-xs"><i class="ph-bold ph-spinner animate-spin text-base"></i> Carregando manutenções...</td></tr>`;

    const { data, error } = await db
      .from('manutencoes_preventivas')
      .select('*')
      .order('id', { ascending: false });

    if (error) throw error;

    if (!data || data.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400 text-xs">Nenhuma manutenção registrada até o momento.</td></tr>`;
      return;
    }

    tbody.innerHTML = '';
    data.forEach(m => {
      let dataFmt = '-';
      if (m.data_ultima_troca) {
        const partes = m.data_ultima_troca.split('-');
        if (partes.length === 3) dataFmt = `${partes[2]}/${partes[1]}/${partes[0]}`;
        else dataFmt = m.data_ultima_troca;
      }

      const kmFmt = m.km_ultima_troca ? `${Number(m.km_ultima_troca).toLocaleString('pt-BR')} km` : '-';
      const valorFmt = Number(m.valor_total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

      let cupomHTML = `<span class="text-[10px] text-slate-400">Sem anexo</span>`;
      if (m.url_comprovante) {
        cupomHTML = `
          <a href="${m.url_comprovante}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-xs font-bold transition">
            <i class="ph-bold ph-file-text"></i> Ver Nota
          </a>
        `;
      }

      const tr = document.createElement('tr');
      tr.className = "hover:bg-slate-50 transition border-b border-slate-100";
      tr.innerHTML = `
        <td class="py-3 px-3 font-mono text-xs text-slate-600">${dataFmt}</td>
        <td class="py-3 px-3 font-bold text-slate-800">${m.placa || '-'}</td>
        <td class="py-3 px-3 text-slate-700 text-xs">${m.item || '-'}</td>
        <td class="py-3 px-3 font-mono font-bold text-slate-800 text-xs">${kmFmt}</td>
        <td class="py-3 px-3 font-mono text-emerald-700 font-bold text-xs">${valorFmt}</td>
        <td class="py-3 px-3 text-slate-600 text-xs">${m.oficina || '-'}</td>
        <td class="py-3 px-3 text-center">${cupomHTML}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    console.error("Erro ao carregar histórico de manutenções:", err);
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-rose-500 text-xs">Erro ao carregar manutenções: ${err.message}</td></tr>`;
  }
}

// =========================================================================
// 10. EXPOSIÇÃO GLOBAL (WINDOW)
// =========================================================================
window.setModule = setModule;
window.setSubTab = setSubTab;
window.fazerLogout = fazerLogout;
window.toggleOutroOrigem = toggleOutroOrigem;
window.toggleOutroDestino = toggleOutroDestino;
window.handleInicioRota = handleInicioRota;
window.handleFimRota = handleFimRota;
window.handleCadVeiculo = handleCadVeiculo;
window.abrirModalEditVeiculo = abrirModalEditVeiculo;
window.fecharModalEditVeiculo = fecharModalEditVeiculo;
window.handleSalvarEditVeiculo = handleSalvarEditVeiculo;
window.handleApagarVeiculo = handleApagarVeiculo;
window.toggleVerSenhaEdicao = toggleVerSenhaEdicao;
window.handleCadUsuario = handleCadUsuario;
window.abrirModalEditUsuario = abrirModalEditUsuario;
window.fecharModalEditUsuario = fecharModalEditUsuario;
window.handleSalvarEditUsuario = handleSalvarEditUsuario;
window.handleApagarUsuario = handleApagarUsuario;
window.atualizarKmInicialPreenchido = atualizarKmInicialPreenchido;
window.selecionarRotaFim = selecionarRotaFim;
window.calcularKmPercorrido = calcularKmPercorrido;
window.toggleAnomaliaInput = toggleAnomaliaInput;
window.filtrarHistorico = filtrarHistorico;
window.abrirInicioDireto = abrirInicioDireto;
window.abrirFinalizacaoDireta = abrirFinalizacaoDireta;
window.ehAdminMaster = ehAdminMaster;
window.ehGestorOuAdmin = ehGestorOuAdmin;
window.carregarModelosReferencia = carregarModelosReferencia;
window.aoSelecionarModeloReferencia = aoSelecionarModeloReferencia;
window.popularSelectManutencaoAba = popularSelectManutencaoAba;
window.atualizarKmManutencaoAba = atualizarKmManutencaoAba;
window.renderPreviewCardSaida = renderPreviewCardSaida;
window.renderPreviewCardRetorno = renderPreviewCardRetorno;
window.aoMudarVeiculoInicio = aoMudarVeiculoInicio;
window.aoMudarRotaFim = aoMudarRotaFim;
window.obterImagemVeiculo = obterImagemVeiculo;
window.mapearImagemCarro = mapearImagemCarro;
window.plotarRotaNoMapa = plotarRotaNoMapa;
window.renderRankingEcoDriving = renderRankingEcoDriving;
window.abrirModalAuditoria = abrirModalAuditoria;
window.fecharModalAuditoria = fecharModalAuditoria;
window.carregarListaAuditoriaModal = carregarListaAuditoriaModal;
window.resolverAlertaAuditoria = resolverAlertaAuditoria;
window.abrirModalTrocarSenha = abrirModalTrocarSenha;
window.fecharModalTrocarSenha = fecharModalTrocarSenha;
window.handleAlterarMinhaSenha = handleAlterarMinhaSenha;
window.obterNomeMotoristaFormatado = obterNomeMotoristaFormatado;
window.formatarTempoSegundos = formatarTempoSegundos;
window.salvarConfirmacaoManutencaoAba = salvarConfirmacaoManutencaoAba;
window.previewImagemManutencao = previewImagemManutencao;
window.carregarHistoricoManutencoes = carregarHistoricoManutencoes;

// =========================================================================
// INICIALIZAÇÃO
// =========================================================================
document.addEventListener('DOMContentLoaded', async () => {
  await carregarTodosDadosDoBanco();
  await carregarModelosReferencia();

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('modulo') === 'gestao') {
    if (typeof setModule === 'function') {
      setModule('gestao');
    }
    if (typeof setSubTab === 'function') {
      setSubTab('gestao', 'dashboard');
    }
  }

  solicitarPermissaoNotificacoes();
  verificarRotasExcedidas12h();
  setInterval(verificarRotasExcedidas12h, 5 * 60 * 1000);
});
