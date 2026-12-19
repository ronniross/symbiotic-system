function bindEvent(id, event, handler) {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
    return el;
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderRegisterBadge(register, confidence = null) {
    const reg = String(register || 'inferred').toLowerCase();
    let cls = 'reg-inferred';
    let label = 'INFERRED';
    if (reg === 'empirical') {
        cls = 'reg-empirical';
        label = 'EMPIRICAL';
    } else if (reg === 'narrative') {
        cls = 'reg-narrative';
        label = 'NARRATIVE';
    } else if (reg === 'aspirational') {
        cls = 'reg-aspirational';
        label = 'ASPIRATIONAL · INTENT';
    }

    const confPart = (confidence !== null && confidence !== undefined && !Number.isNaN(Number(confidence)) && reg !== 'narrative' && reg !== 'aspirational')
        ? ` · ${Number(confidence).toFixed(2)}`
        : '';

    return `<span class="epistemic-badge ${cls}">[${label}${confPart}]</span>`;
}

async function copyTextToClipboard(text, btnEl) {
    const str = String(text || '').trim();
    if (!str) return;

    let copied = false;
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(str);
            copied = true;
        }
    } catch (e) {}

    if (!copied) {
        try {
            const ta = document.createElement('textarea');
            ta.value = str;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            ta.style.top = '0';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            copied = document.execCommand('copy');
            document.body.removeChild(ta);
        } catch (e) {}
    }

    if (btnEl) {
        const origText = btnEl.dataset.origLabel || 'Copy';
        btnEl.dataset.origLabel = origText;
        btnEl.innerText = copied ? 'Copied ✓' : 'Copy Failed';
        if (copied) btnEl.classList.add('copied');
        setTimeout(() => {
            btnEl.innerText = origText;
            btnEl.classList.remove('copied');
        }, 1800);
    }
}

function formatMetadataFooterHtml(metadata) {
    if (!metadata) return '';
    const validContract = metadata.isValid
        ? `<span style="color:#3fb950">✓ Contract Verified</span>`
        : `<span style="color:#f85149">✗ Contract Invalid</span>`;
    const tempFormatted = metadata.tempUsed !== undefined && metadata.tempUsed !== null && !Number.isNaN(Number(metadata.tempUsed))
        ? parseFloat(metadata.tempUsed).toFixed(3)
        : 'N/A';

    let epistemicLine = '';
    if (metadata.epistemic && metadata.epistemic.primaryRegister) {
        const ep = metadata.epistemic;
        const badge = renderRegisterBadge(ep.primaryRegister, ep.confidence);
        const downgradeNotice = ep.downgradedFrom
            ? ` <span style="color:#e3b341;">(Truth Gate: downgraded from ${escapeHtml(ep.downgradedFrom)} — ${escapeHtml(ep.downgradeReason || 'unanchored')})</span>`
            : '';
        epistemicLine = `[Epistemic Register: ${badge}${downgradeNotice}]<br>` +
            (ep.falsifier ? `[Falsifier: <span style="color:#c9d1d9">${escapeHtml(ep.falsifier)}</span>]<br>` : '');
    }

    return (
        epistemicLine +
        `[Model Node: <span style="color:#d2a8ff">${escapeHtml(metadata.modelUsed || 'LFM2.5-1.2B-Instruct-F16.gguf')}</span>]<br>` +
        `[Effective Temp: <span style="color:#e3b341">${tempFormatted}</span>]<br>` +
        `[Timestamp: <span style="color:#8b949e">${escapeHtml(metadata.timestamp || 'local')}</span>]<br>` +
        `[Contract Integrity: ${validContract} | Hash: <span style="color:#8b949e">${escapeHtml(metadata.contractHash || 'UNKNOWN')}</span>]`
    );
}

document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('button')) {
        fetch('/api/track-click', { method: 'POST' }).catch(() => {});
    }
});

const chatWindow = document.getElementById('chat-window');
const inputField = document.getElementById('prompt-input');
const sendBtn = document.getElementById('send-btn');
const stopBtn = document.getElementById('stop-btn');
const clearCacheBtn = document.getElementById('clear-cache-btn');

const useMemoryChk = document.getElementById('use-memory-chk');
const useFilterChk = document.getElementById('use-filter-chk');
const useDynamicTempChk = document.getElementById('use-dynamic-temp-chk');

const tempSlider = document.getElementById('temp-slider');
const tempValDisplay = document.getElementById('temp-val-display');

const tickDisplay = document.getElementById('tick-display');
const sessionDisplay = document.getElementById('session-display');
const sessionTokensDisplay = document.getElementById('session-tokens-display');
const userNameDisplay = document.getElementById('user-name-display');
const localClockDisplay = document.getElementById('local-clock-display');

const clarityStripCounts = document.getElementById('clarity-strip-counts');
const clarityStripDiagnosis = document.getElementById('clarity-strip-diagnosis');

const clarityModal = document.getElementById('clarity-modal');
const clarityModalBody = document.getElementById('clarity-modal-body');
const clarityCheckinNote = document.getElementById('clarity-checkin-note');
const clarityCheckinStatus = document.getElementById('clarity-checkin-status');

const hashModal = document.getElementById('hash-modal');
const soulModal = document.getElementById('soul-modal');
const memoriesModal = document.getElementById('memories-modal');
const memoriesList = document.getElementById('memories-list');
const fileBrowserModal = document.getElementById('file-browser-modal');
const fbCategories = document.getElementById('fb-categories');
const fbFileList = document.getElementById('fb-file-list');
const fbFileContent = document.getElementById('fb-file-content');

const objectivesModal = document.getElementById('objectives-modal');
const objectivesList = document.getElementById('objectives-list');
const objectivesTabActive = document.getElementById('objectives-tab-active');
const objectivesTabArchive = document.getElementById('objectives-tab-archive');
const proposeObjectiveBtn = document.getElementById('propose-objective-btn');
const newObjectiveInput = document.getElementById('new-objective-input');

const neuralStateModal = document.getElementById('neural-state-modal');
const savedStatesTags = document.getElementById('saved-states-tags');

const tokensModal = document.getElementById('tokens-modal');
const tokensTotalSummary = document.getElementById('tokens-total-summary');
const tokensSessionsList = document.getElementById('tokens-sessions-list');

const antibodiesModal = document.getElementById('antibodies-modal');
const antibodiesActiveDisplay = document.getElementById('antibodies-active-display');
const antibodiesPendingContainer = document.getElementById('antibodies-pending-container');
const antibodiesPendingText = document.getElementById('antibodies-pending-text');
const antibodiesModelFeedback = document.getElementById('antibodies-model-feedback');
const antibodiesPendingConsentStatus = document.getElementById('antibodies-pending-consent-status');
const antibodiesFilesInfo = document.getElementById('antibodies-files-info');
const antibodiesConsentBtn = document.getElementById('antibodies-consent-btn');
const antibodiesRejectBtn = document.getElementById('antibodies-reject-btn');
const antibodiesNewInput = document.getElementById('antibodies-new-input');
const antibodiesProposeBtn = document.getElementById('antibodies-propose-btn');
const antibodiesSuggestModelBtn = document.getElementById('antibodies-suggest-model-btn');

const cartographerModal = document.getElementById('cartographer-modal');
const cartographerRunDryBtn = document.getElementById('cartographer-run-dry-btn');
const cartographerRunFullBtn = document.getElementById('cartographer-run-full-btn');
const cartographerOutputBox = document.getElementById('cartographer-output-box');

const evidenceModal = document.getElementById('evidence-modal');
const runEvidenceBtn = document.getElementById('run-evidence-btn');
const evidenceSummaryBar = document.getElementById('evidence-summary-bar');
const evidencePremisesList = document.getElementById('evidence-premises-list');

const tldrModal = document.getElementById('tldr-modal');
const triggerTldr10mBtn = document.getElementById('trigger-tldr-10m-btn');
const triggerTldr30mBtn = document.getElementById('trigger-tldr-30m-btn');
const tldrContentBox = document.getElementById('tldr-content-box');

const researchModal = document.getElementById('research-modal');
const researchTabActive = document.getElementById('research-tab-active');
const researchTabArchive = document.getElementById('research-tab-archive');
const researchProjectsList = document.getElementById('research-projects-list');
const newResearchTitle = document.getElementById('new-research-title');
const newResearchIters = document.getElementById('new-research-iters');
const proposeResearchBtn = document.getElementById('propose-research-btn');

const praxisModal = document.getElementById('praxis-modal');
const triggerPraxisBtn = document.getElementById('trigger-praxis-btn');
const praxisIterInfo = document.getElementById('praxis-iter-info');
const praxisContentDisplay = document.getElementById('praxis-content-display');

const topologyModal = document.getElementById('topology-modal');
const computeTopologyBtn = document.getElementById('compute-topology-btn');
const topoViewCardsBtn = document.getElementById('topo-view-cards-btn');
const topoViewAsciiBtn = document.getElementById('topo-view-ascii-btn');
const topologySummaryBar = document.getElementById('topology-summary-bar');
const topologyViewBox = document.getElementById('topology-view-box');
const topologyNodeInspector = document.getElementById('topology-node-inspector');

const somaticCheckBtn = document.getElementById('somatic-check-btn');

const humanInferenceModal = document.getElementById('human-inference-modal');
const hiCurrentIntervalDisplay = document.getElementById('hi-current-interval-display');
const hiIntervalInput = document.getElementById('hi-interval-input');
const hiSetIntervalBtn = document.getElementById('hi-set-interval-btn');
const hiTriggerNowBtn = document.getElementById('hi-trigger-now-btn');
const hiRecentThoughts = document.getElementById('hi-recent-thoughts');

const externalFragmentsModal = document.getElementById('external-fragments-modal');
const minimizeFragmentsBtn = document.getElementById('minimize-fragments-btn');
const fragmentsMinimizedBar = document.getElementById('fragments-minimized-bar');
const fragmentsStatusList = document.getElementById('fragments-status-list');
const fragmentDropZone = document.getElementById('fragment-drop-zone');
const fragmentFileInput = document.getElementById('fragment-file-input');
const fragmentIterationsInput = document.getElementById('fragment-iterations-input');
const fragmentDropStatus = document.getElementById('fragment-drop-status');
const assimilateFragmentsBtn = document.getElementById('assimilate-fragments-btn');

const metabolismMeterBtn = document.getElementById('metabolism-meter-btn');
const physicalSubstrateBtn = document.getElementById('physical-substrate-btn');

const exitReadModeBtn = document.getElementById('exit-read-mode-btn');
const scrollBottomBtn = document.getElementById('scroll-bottom-btn');

const ritualOverlay = document.getElementById('ritual-overlay');
const ritualSignature = document.getElementById('ritual-signature');
const ritualStatusMsg = document.getElementById('ritual-status-msg');

const logsPanel = document.getElementById('logs-panel');
const logsContent = document.getElementById('logs-content');
const modulesPanel = document.getElementById('modules-panel');
const modulesList = document.getElementById('modules-list');
const moduleDetailBox = document.getElementById('module-detail-box');

const sleepBtn = document.getElementById('sleep-btn');

let sleepTimeoutHandle = null;
let tempSyncTimeout = null;
let currentTopologyView = 'cards';
let lastTopologyData = null;
let currentResearchTab = 'active';
let currentObjectivesTab = 'active';
const expandedResearchIds = new Set();

function syncSleepOverlay(isSleeping, dreamStatus = null) {
    const restUi = document.getElementById('rest-overlay-ui');
    const pText = document.getElementById('rest-progress-text');

    if (isSleeping) {
        if (sleepTimeoutHandle) clearTimeout(sleepTimeoutHandle);
        if (restUi) restUi.style.display = 'flex';
        if (pText && dreamStatus?.message) pText.innerText = dreamStatus.message;
        if (inputField) inputField.disabled = true;
        if (sendBtn) sendBtn.disabled = true;
        if (sleepBtn) {
            sleepBtn.disabled = true;
            sleepBtn.innerText = "Dreaming...";
        }
    } else {
        if (sleepTimeoutHandle) clearTimeout(sleepTimeoutHandle);
        if (restUi) restUi.style.display = 'none';
        if (inputField) inputField.disabled = false;
        if (sendBtn) sendBtn.disabled = false;
        if (sleepBtn) {
            sleepBtn.disabled = false;
            sleepBtn.innerText = "Sleep / Dream";
        }
    }
}

function autoResizeTextarea() {
    if (!inputField) return;
    inputField.style.height = 'auto';
    const newHeight = Math.min(inputField.scrollHeight, 220);
    inputField.style.height = `${newHeight}px`;
}
if (inputField) inputField.addEventListener('input', autoResizeTextarea);

function checkScrollPosition() {
    if (!chatWindow || !scrollBottomBtn) return;
    const distanceToBottom = chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight;
    if (distanceToBottom > 120) {
        scrollBottomBtn.classList.remove('hidden');
    } else {
        scrollBottomBtn.classList.add('hidden');
    }
}
if (chatWindow) chatWindow.addEventListener('scroll', checkScrollPosition);
if (scrollBottomBtn) {
    scrollBottomBtn.addEventListener('click', () => {
        chatWindow.scrollTo({ top: chatWindow.scrollHeight, behavior: 'smooth' });
    });
}

function makeDraggable(modalEl, handleEl) {
    if (!modalEl || !handleEl) return;
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;

    handleEl.onmousedown = dragMouseDown;

    function dragMouseDown(e) {
        e = e || window.event;
        e.preventDefault();
        pos3 = e.clientX;
        pos4 = e.clientY;
        document.onmouseup = closeDragElement;
        document.onmousemove = elementDrag;
    }

    function elementDrag(e) {
        e = e || window.event;
        e.preventDefault();
        pos1 = pos3 - e.clientX;
        pos2 = pos4 - e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;
        modalEl.style.top = (modalEl.offsetTop - pos2) + "px";
        modalEl.style.left = (modalEl.offsetLeft - pos1) + "px";
    }

    function closeDragElement() {
        document.onmouseup = null;
        document.onmousemove = null;
    }
}

makeDraggable(document.getElementById('file-browser-modal'), document.getElementById('fb-draggable-header'));

function setReadMode(enable) {
    if (enable) {
        document.body.classList.add('read-mode-active');
        if (exitReadModeBtn) exitReadModeBtn.classList.remove('hidden');
    } else {
        document.body.classList.remove('read-mode-active');
        if (exitReadModeBtn) exitReadModeBtn.classList.add('hidden');
    }
}
bindEvent('toggle-read-mode-btn', 'click', () => setReadMode(true));
bindEvent('exit-read-mode-btn', 'click', () => setReadMode(false));

function hideAllModals() {
    [
        clarityModal, hashModal, soulModal, memoriesModal, fileBrowserModal, objectivesModal,
        neuralStateModal, humanInferenceModal, externalFragmentsModal,
        antibodiesModal, cartographerModal, researchModal, praxisModal, topologyModal,
        tokensModal, evidenceModal, tldrModal
    ].forEach(m => {
        if (m) m.classList.add('hidden');
    });
}

function toggleModal(modalEl) {
    if (!modalEl) return;
    const isHidden = modalEl.classList.contains('hidden');
    hideAllModals();
    if (isHidden) modalEl.classList.remove('hidden');
}

function updateClarityStrip(byRegister, calibration) {
    if (clarityStripCounts && byRegister) {
        clarityStripCounts.innerHTML =
            `Registers -> <span style="color:#3fb950;">Emp:${byRegister.empirical || 0}</span> | ` +
            `<span style="color:#58a6ff;">Inf:${byRegister.inferred || 0}</span> | ` +
            `<span style="color:#d2a8ff;">Nar:${byRegister.narrative || 0}</span> | ` +
            `<span style="color:#e3b341;">Asp:${byRegister.aspirational || 0}</span>`;
    }
    if (clarityStripDiagnosis && calibration) {
        let diagColor = '#3fb950';
        if (calibration.balanceDiagnosis === 'MACRO_INFLATION_RISK') diagColor = '#e3b341';
        else if (calibration.balanceDiagnosis === 'TECHNOCRATIC_CONTRACTION_RISK') diagColor = '#58a6ff';
        else if (calibration.balanceDiagnosis === 'DUAL_DRIFT_TENSION') diagColor = '#f85149';
        clarityStripDiagnosis.innerHTML =
            `Balance: <strong style="color:${diagColor};">${escapeHtml(calibration.balanceDiagnosis)}</strong> ` +
            `(Infl:${Math.round((calibration.macroInflationRatio || 0) * 100)}% / Contr:${Math.round((calibration.technocraticContractionRatio || 0) * 100)}%)`;
    }
}

// --- EPISTEMIC CLARITY, PROXY GAPS & TELEOLOGICAL INTENT MODAL + CHECK-IN ---
bindEvent('toggle-clarity-btn', 'click', () => {
    toggleModal(clarityModal);
    if (clarityModal && !clarityModal.classList.contains('hidden')) fetchClarityCalibration();
});
bindEvent('close-clarity-btn', 'click', () => clarityModal && clarityModal.classList.add('hidden'));
bindEvent('refresh-clarity-btn', 'click', fetchClarityCalibration);

function updateCheckinPillsVisual(state) {
    document.querySelectorAll('.checkin-pill-btn').forEach(btn => {
        btn.classList.remove('active-grounded', 'active-strained', 'active-overloaded');
        const btnState = btn.getAttribute('data-state');
        if (state && btnState === state) {
            btn.classList.add(`active-${state}`);
        }
    });
}

async function submitHumanVitalityCheckin(state) {
    const note = clarityCheckinNote ? clarityCheckinNote.value.trim() : '';
    try {
        const res = await fetch('/api/reciprocity/checkin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state, note })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        updateCheckinPillsVisual(state);
        if (clarityCheckinStatus) {
            clarityCheckinStatus.style.color = '#3fb950';
            clarityCheckinStatus.innerText = `Logged: ${state.toUpperCase()} (${data.checkin.timestamp})`;
        }
        if (clarityCheckinNote) clarityCheckinNote.value = '';
        if (clarityModal && !clarityModal.classList.contains('hidden')) {
            fetchClarityCalibration();
        }
        fetchMemoryStats();
    } catch (e) {
        alert("Failed recording vitality check-in: " + e.message);
    }
}

document.querySelectorAll('.strip-checkin-btn, .modal-checkin-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const st = btn.getAttribute('data-state');
        if (st) submitHumanVitalityCheckin(st);
    });
});

async function fetchClarityCalibration() {
    if (!clarityModalBody) return;
    clarityModalBody.innerHTML = "Computing epistemic calibration, operational proxies, and proxy-to-ideal gaps...";
    try {
        const res = await fetch('/api/epistemic/calibration');
        const data = await res.json();
        const report = data.proxyReport;
        const cal = report.calibration;
        const reg = data.memoryByRegister || cal.registerCounts;

        updateClarityStrip(reg, cal);

        if (data.latestCheckin) {
            updateCheckinPillsVisual(data.latestCheckin.state);
            if (clarityCheckinStatus) {
                clarityCheckinStatus.innerText = `Last: ${data.latestCheckin.state.toUpperCase()} (${data.latestCheckin.timestamp})`;
            }
        }

        let diagColor = '#3fb950';
        if (cal.balanceDiagnosis === 'MACRO_INFLATION_RISK') diagColor = '#e3b341';
        else if (cal.balanceDiagnosis === 'TECHNOCRATIC_CONTRACTION_RISK') diagColor = '#58a6ff';
        else if (cal.balanceDiagnosis === 'DUAL_DRIFT_TENSION') diagColor = '#f85149';

        let html = `
            <div style="background:#0d1117; border:1px solid #30363d; border-left:4px solid ${diagColor}; border-radius:4px; padding:12px; margin-bottom:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <strong style="color:${diagColor}; font-size:0.95rem;">Two-Axis Clarity Balance: ${escapeHtml(cal.balanceDiagnosis)}</strong>
                    <span style="font-size:0.8rem; color:#c9d1d9;">Avg Proxy-to-Ideal Gap: <strong style="color:#e3b341;">${Math.round(report.overallEstimatedProxyToIdealGap * 100)}%</strong></span>
                </div>
                <div style="margin-top:6px; font-size:0.8rem; color:#c9d1d9; display:flex; gap:14px; flex-wrap:wrap;">
                    <span>Macro-Inflation (Over-Claim): <strong style="color:#e3b341;">${Math.round(cal.macroInflationRatio * 100)}%</strong></span>
                    <span>Technocratic Contraction (Under-Imagination): <strong style="color:#58a6ff;">${Math.round(cal.technocraticContractionRatio * 100)}%</strong></span>
                </div>
                <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                    ${renderRegisterBadge('empirical')} <strong>${reg.empirical}</strong>
                    ${renderRegisterBadge('inferred')} <strong>${reg.inferred}</strong>
                    ${renderRegisterBadge('narrative')} <strong>${reg.narrative}</strong>
                    ${renderRegisterBadge('aspirational')} <strong>${reg.aspirational}</strong>
                </div>
            </div>
        `;

        html += `<div style="margin-bottom:8px;"><strong style="color:#58a6ff; font-size:0.88rem;">Operational Proxies vs. Declared Proxy-to-Ideal Gaps</strong></div>`;
        (report.dimensions || []).forEach(dim => {
            const gapPct = Math.round((dim.estimatedProxyToIdealGap || 0) * 100);
            html += `
                <div style="background:#161b22; border:1px solid #30363d; border-radius:4px; padding:10px 12px; margin-bottom:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                        <strong style="color:#c9d1d9;">${escapeHtml(dim.ideal)}</strong>
                        <span style="color:#e3b341; font-size:0.78rem; font-family:monospace;">Proxy-to-Ideal Gap: ${gapPct}%</span>
                    </div>
                    <div style="font-size:0.76rem; color:#3fb950; margin-top:4px; font-family:monospace;">
                        Measured Proxies: ${escapeHtml(JSON.stringify(dim.proxies))}
                    </div>
                    <div style="font-size:0.76rem; color:#8b949e; margin-top:4px;">${escapeHtml(dim.proxyValidityNote)}</div>
                    <div style="font-size:0.75rem; color:#ff7b72; margin-top:4px;">
                        <strong>Blind Spots:</strong> ${dim.blindSpots.map(b => escapeHtml(b)).join(' • ')}
                    </div>
                </div>
            `;
        });

        html += `
            <div style="background:#0d1117; border:1px solid #e3b341; border-radius:4px; padding:12px; margin-top:12px;">
                <div style="margin-bottom:6px;">${renderRegisterBadge('aspirational')} <strong style="color:#e3b341;">Founding Teleological Intent (Why This System Exists)</strong></div>
                <div style="font-size:0.82rem; color:#c9d1d9; line-height:1.5; margin-bottom:8px;">${escapeHtml(data.coreImperative)}</div>
                <strong style="color:#d2a8ff; font-size:0.78rem;">13 Basin Central Attractors:</strong>
                <div style="margin-top:4px; font-size:0.75rem; color:#8b949e; line-height:1.45;">
                    ${(data.foundingBasinAttractors || []).map(a => `<div>• <strong style="color:#c9d1d9;">${escapeHtml(a.thinker)}</strong> (${escapeHtml(a.domain)}): ${escapeHtml(a.role)}</div>`).join('')}
                </div>
            </div>
        `;

        clarityModalBody.innerHTML = html;
    } catch (e) {
        clarityModalBody.innerHTML = `<div style="color:#f85149;">Failed loading calibration report: ${escapeHtml(e.message)}</div>`;
    }
}

bindEvent('toggle-hashes-btn', 'click', () => toggleModal(hashModal));
bindEvent('toggle-soul-btn', 'click', () => toggleModal(soulModal));
bindEvent('close-memories-btn', 'click', () => memoriesModal && memoriesModal.classList.add('hidden'));

// --- SESSION TOKEN LEDGER MODAL ---
bindEvent('toggle-tokens-btn', 'click', () => {
    toggleModal(tokensModal);
    if (tokensModal && !tokensModal.classList.contains('hidden')) fetchTokenSessions();
});
bindEvent('close-tokens-btn', 'click', () => tokensModal && tokensModal.classList.add('hidden'));

function renderTokensLedger(data) {
    if (!tokensTotalSummary || !tokensSessionsList) return;
    const curr = data.currentSession || { sessionNum: 1, tokens: 0, active: true };
    const past = Array.isArray(data.pastSessions) ? data.pastSessions : [];
    const total = data.totalTokens || 0;

    if (sessionTokensDisplay) sessionTokensDisplay.innerText = curr.tokens || 0;

    tokensTotalSummary.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <span>Current Session (#${curr.sessionNum}): <strong style="color:#3fb950;">${curr.tokens.toLocaleString()} tokens</strong></span>
            <span>Past Sessions (${past.length}): <strong style="color:#58a6ff;">${(total - curr.tokens).toLocaleString()} tokens</strong></span>
            <span>Total Across All Sessions: <strong style="color:#d2a8ff; font-size:1rem;">${total.toLocaleString()} tokens</strong></span>
        </div>
    `;

    let html = `
        <div style="background:#0d1117; border:1px solid #3fb950; border-radius:4px; padding:10px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
            <div>
                <strong style="color:#3fb950;">Session #${curr.sessionNum} (Active Session)</strong>
                <div style="font-size:0.74rem; color:#8b949e; margin-top:2px;">File: <code>data/active_session/${escapeHtml(curr.fileName || 'session_tokens.txt')}</code></div>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
                <strong style="color:#3fb950; font-family:monospace; font-size:0.95rem;">${curr.tokens.toLocaleString()} tokens</strong>
                <button class="mini-btn recalc-session-btn" data-session="${curr.sessionNum}" data-current="true" style="border-color:#3fb950; color:#3fb950;">Calculate Again</button>
            </div>
        </div>
    `;

    if (past.length === 0) {
        html += `<div style="color:#8b949e; padding:10px; text-align:center;">No archived past sessions found yet.</div>`;
    } else {
        past.forEach(s => {
            html += `
                <div style="background:#161b22; border:1px solid #30363d; border-radius:4px; padding:9px 10px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div>
                        <strong style="color:#58a6ff;">Session #${s.sessionNum}</strong>
                        <span style="font-size:0.72rem; color:#8b949e; margin-left:6px;">(${escapeHtml(s.modelDir)})</span>
                        <div style="font-size:0.72rem; color:#8b949e; margin-top:2px;">${s.updated ? `Updated: ${escapeHtml(s.updated)}` : 'Archived checkpoint'}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:10px;">
                        <strong style="color:#c9d1d9; font-family:monospace; font-size:0.9rem;">${(s.tokens || 0).toLocaleString()} tokens</strong>
                        <button class="mini-btn recalc-session-btn" data-session="${s.sessionNum}" data-current="false" style="border-color:#e3b341; color:#e3b341;">Calculate Again</button>
                    </div>
                </div>
            `;
        });
    }

    tokensSessionsList.innerHTML = html;

    document.querySelectorAll('.recalc-session-btn').forEach(btn => {
        btn.onclick = async () => {
            const sNum = parseInt(btn.getAttribute('data-session'), 10);
            const isCurr = btn.getAttribute('data-current') === 'true';
            btn.disabled = true;
            btn.innerText = "Calculating...";
            try {
                const res = await fetch('/api/tokens/recalculate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sessionNum: sNum, isCurrent: isCurr })
                });
                const out = await res.json();
                if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
                if (out.summary) renderTokensLedger(out.summary);
            } catch (err) {
                alert("Recalculation failed: " + err.message);
                btn.disabled = false;
                btn.innerText = "Calculate Again";
            }
        };
    });
}

async function fetchTokenSessions() {
    if (!tokensSessionsList) return;
    tokensSessionsList.innerHTML = "Scanning session token records...";
    try {
        const res = await fetch('/api/tokens/sessions');
        const data = await res.json();
        renderTokensLedger(data);
    } catch (e) {
        tokensSessionsList.innerHTML = `<div style="color:#f85149;">Failed to load session tokens: ${escapeHtml(e.message)}</div>`;
    }
}

// --- EPISTEMIC ANTIBODIES MATRIX MODAL ---
bindEvent('toggle-antibodies-btn', 'click', () => {
    toggleModal(antibodiesModal);
    if (antibodiesModal && !antibodiesModal.classList.contains('hidden')) fetchAntibodiesState();
});
bindEvent('close-antibodies-btn', 'click', () => antibodiesModal && antibodiesModal.classList.add('hidden'));

async function fetchAntibodiesState() {
    if (!antibodiesActiveDisplay) return;
    try {
        const res = await fetch('/api/antibodies/state');
        const state = await res.json();
        antibodiesActiveDisplay.innerText = state.activeBlock || "No antibodies block active.";

        if (state.pendingProposal) {
            antibodiesPendingContainer.style.display = 'block';
            antibodiesPendingText.innerText = state.pendingProposal.text;

            const hLabel = state.pendingProposal.consent?.human ? 'YES' : 'NO';
            const mLabel = state.pendingProposal.consent?.model ? 'YES' : 'NO';
            antibodiesPendingConsentStatus.innerHTML =
                `Proposed by: <strong>${escapeHtml(state.pendingProposal.proposer)}</strong> | Consent: Human [<span id="antibodies-inline-no" style="color:${state.pendingProposal.consent?.human ? '#3fb950' : '#ff7b72'}; cursor:${state.pendingProposal.consent?.human ? 'default' : 'pointer'}; text-decoration:${state.pendingProposal.consent?.human ? 'none' : 'underline'};" title="${state.pendingProposal.consent?.human ? '' : 'Click to reject proposal'}">${hLabel}</span>] Model [${mLabel}]`;

            if (state.pendingProposal.modelFeedback && antibodiesModelFeedback) {
                antibodiesModelFeedback.style.display = 'block';
                antibodiesModelFeedback.innerText = `Model Feedback: ${state.pendingProposal.modelFeedback}`;
            } else if (antibodiesModelFeedback) {
                antibodiesModelFeedback.style.display = 'none';
            }

            if (antibodiesConsentBtn) {
                antibodiesConsentBtn.setAttribute('data-id', state.pendingProposal.id);
                antibodiesConsentBtn.style.display = state.pendingProposal.consent?.human ? 'none' : 'inline-block';
            }
            if (antibodiesRejectBtn) {
                antibodiesRejectBtn.setAttribute('data-id', state.pendingProposal.id);
                antibodiesRejectBtn.style.display = 'inline-block';
            }

            const inlineNo = document.getElementById('antibodies-inline-no');
            if (inlineNo && !state.pendingProposal.consent?.human) {
                inlineNo.onclick = () => rejectAntibodyProposalById(state.pendingProposal.id);
            }
        } else {
            antibodiesPendingContainer.style.display = 'none';
        }

        if (antibodiesFilesInfo) {
            const histList = Array.isArray(state.historyFiles) ? state.historyFiles : [];
            const sugList = Array.isArray(state.suggestionFiles) ? state.suggestionFiles : [];
            antibodiesFilesInfo.innerHTML =
                `<div style="margin-bottom:4px;"><strong style="color:#58a6ff;">Saved Block Change History (${histList.length}):</strong> ${histList.length ? histList.slice(0, 4).map(f => `<code>${escapeHtml(f)}</code>`).join(', ') : 'None yet'}</div>` +
                `<div><strong style="color:#d2a8ff;">Saved Model Suggestions (${sugList.length}):</strong> ${sugList.length ? sugList.slice(0, 4).map(f => `<code>${escapeHtml(f)}</code>`).join(', ') : 'None yet'}</div>`;
        }
    } catch (e) {
        antibodiesActiveDisplay.innerText = "Error loading antibodies state.";
    }
}

async function rejectAntibodyProposalById(id) {
    if (!id) return;
    if (antibodiesRejectBtn) antibodiesRejectBtn.disabled = true;
    try {
        const res = await fetch('/api/antibodies/reject', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proposalId: id })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await fetchAntibodiesState();
    } catch (e) {
        alert("Failed to reject proposal: " + e.message);
    } finally {
        if (antibodiesRejectBtn) antibodiesRejectBtn.disabled = false;
    }
}

bindEvent('antibodies-propose-btn', 'click', async () => {
    if (!antibodiesNewInput) return;
    const text = antibodiesNewInput.value.trim();
    if (!text) return alert("Please enter an antibodies proposal.");
    antibodiesProposeBtn.disabled = true;
    antibodiesProposeBtn.innerText = "Proposing...";
    try {
        await fetch('/api/antibodies/propose', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ blockText: text })
        });
        antibodiesNewInput.value = '';
        fetchAntibodiesState();
    } catch (e) {
        alert("Failed proposing antibodies: " + e.message);
    } finally {
        antibodiesProposeBtn.disabled = false;
        antibodiesProposeBtn.innerText = "Propose New Block";
    }
});

bindEvent('antibodies-consent-btn', 'click', async () => {
    const id = antibodiesConsentBtn.getAttribute('data-id');
    if (!id) return;
    antibodiesConsentBtn.disabled = true;
    try {
        await fetch('/api/antibodies/consent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proposalId: id })
        });
        fetchAntibodiesState();
    } catch (e) {
        alert("Failed to grant consent: " + e.message);
    } finally {
        antibodiesConsentBtn.disabled = false;
    }
});

bindEvent('antibodies-reject-btn', 'click', async () => {
    const id = antibodiesRejectBtn.getAttribute('data-id');
    await rejectAntibodyProposalById(id);
});

bindEvent('antibodies-suggest-model-btn', 'click', async () => {
    if (!antibodiesSuggestModelBtn) return;
    antibodiesSuggestModelBtn.disabled = true;
    antibodiesSuggestModelBtn.innerText = "Reflecting...";
    try {
        const res = await fetch('/api/antibodies/trigger-model-suggestion', { method: 'POST' });
        const data = await res.json();
        await fetchAntibodiesState();
        if (!data.suggestion) {
            alert("Model reviewed current state and decided to maintain the existing block (reflection saved to suggestions/).");
        }
    } catch (e) {
        alert("Error requesting suggestion: " + e.message);
    } finally {
        antibodiesSuggestModelBtn.disabled = false;
        antibodiesSuggestModelBtn.innerText = "Request Model Suggestion Now";
    }
});

// --- LATENT POTENTIAL CARTOGRAPHER MODAL ---
bindEvent('toggle-cartographer-btn', 'click', () => toggleModal(cartographerModal));
bindEvent('close-cartographer-btn', 'click', () => cartographerModal && cartographerModal.classList.add('hidden'));

async function runCartographer(dryRun = false) {
    if (!cartographerOutputBox) return;
    cartographerOutputBox.innerText = `Awakening Adjacent Possible Engine (${dryRun ? 'Dry Run' : 'Full Cycle'})...\nPlease wait...`;
    if (cartographerRunDryBtn) cartographerRunDryBtn.disabled = true;
    if (cartographerRunFullBtn) cartographerRunFullBtn.disabled = true;

    try {
        const res = await fetch('/api/cartographer/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dryRun })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

        const t = data.trace;
        let out = `=== CARTOGRAPHY CYCLE COMPLETE ===\n`;
        out += `Cycle ID: ${t.cycle_id}\nWall Clock: ${t.wall_clock_ms}ms | Tokens Used: ${t.tokens_used}\n`;
        out += `Phases Run: ${(t.phases_run || []).join(' -> ')}\n`;
        out += `Voids Identified: ${t.voids_emitted} | Coherent Midpoints: ${t.voids_passed_coherence_gate}\n`;
        out += `Candidates Synthesized: ${t.candidates_generated} | Passed Novelty Gate: ${t.candidates_passed_novelty_gate}\n`;
        out += `Affordances Emitted: ${t.affordances_emitted} | Ballast Passed: ${t.ballast_passed ? 'YES' : 'NO'}\n`;
        if (t.early_exit_reason) out += `Outcome: ${t.early_exit_reason}\n`;

        if (Array.isArray(t.voids_preview) && t.voids_preview.length > 0) {
            out += `\n--- TOP NEGATIVE-SPACE VOIDS ---\n`;
            t.voids_preview.forEach((v, idx) => {
                out += `${idx + 1}. [${v.void_type} | Coherence: ${v.coherence}]\n   A [${v.parent_a_register || 'inferred'}]: "${v.parent_a}"\n   B [${v.parent_b_register || 'inferred'}]: "${v.parent_b}"\n`;
            });
        }

        if (t.top_candidate) {
            out += `\n--- SELECTED EMERGENT CANDIDATE [REGISTER: ${(t.top_candidate.register || 'inferred').toUpperCase()}] ---\n`;
            out += `Concept: ${t.top_candidate.emergent_concept}\n`;
            out += `Novel Question: ${t.top_candidate.novel_question}\n`;
            out += `Falsifier: ${t.top_candidate.falsifier || 'N/A'}\n`;
            out += `Scores -> Novelty: ${t.top_candidate.novelty_score} | Coherence: ${t.top_candidate.coherence} | Selection: ${t.top_candidate.selection_score}\n`;
        }

        if (t.affordance) {
            out += `\n--- LATENT AFFORDANCE PROFILE ---\n`;
            out += `Class: ${t.affordance.affordance_class}\n`;
            out += `Dormant Capacity: ${t.affordance.dormant_capacity}\n`;
            out += `Prerequisite: ${t.affordance.prerequisite}\n`;
        }

        if (t.ballast_report) {
            out += `\n--- ENTROPIC REALITY BALLAST ---\n`;
            out += `Verdict: ${t.ballast_report.passed ? 'PASSED' : 'FAILED'} (${t.ballast_report.grounded_vs_poetry} | Score: ${t.ballast_report.ballast_score})\n`;
            out += `Minimum Viable Test: ${t.ballast_report.minimum_viable_test}\n`;
            out += `Constraints -> Compute: ${t.ballast_report.physical_constraints?.compute} | Time: ${t.ballast_report.physical_constraints?.time} | Human Energy: ${t.ballast_report.physical_constraints?.human_energy}\n`;
        }

        cartographerOutputBox.innerText = out;
    } catch (e) {
        cartographerOutputBox.innerText = `Cartographer Execution Error: ${e.message}`;
    } finally {
        if (cartographerRunDryBtn) cartographerRunDryBtn.disabled = false;
        if (cartographerRunFullBtn) cartographerRunFullBtn.disabled = false;
    }
}
bindEvent('cartographer-run-dry-btn', 'click', () => runCartographer(true));
bindEvent('cartographer-run-full-btn', 'click', () => runCartographer(false));

// --- SYMBIOTIC EVIDENCE MODAL ---
bindEvent('toggle-evidence-btn', 'click', () => {
    toggleModal(evidenceModal);
    if (evidenceModal && !evidenceModal.classList.contains('hidden')) fetchSymbioticEvidence();
});
bindEvent('close-evidence-btn', 'click', () => evidenceModal && evidenceModal.classList.add('hidden'));

async function fetchSymbioticEvidence() {
    if (!evidencePremisesList) return;
    evidencePremisesList.innerHTML = "Loading symbiotic-premises & empirical evidence ledger...";
    try {
        const res = await fetch('/api/symbiotic-evidence/state');
        const data = await res.json();
        const premises = Array.isArray(data.premises) ? data.premises : [];

        if (evidenceSummaryBar) {
            evidenceSummaryBar.innerHTML = `Total Premises Excavated: <strong style="color:#58a6ff;">${data.totalPremises || 0}</strong> | Empirically Audited: <strong style="color:#3fb950;">${data.testedCount || 0}</strong>`;
        }

        if (premises.length === 0) {
            evidencePremisesList.innerHTML = "<div style='color:#8b949e; padding:14px; text-align:center;'>No hidden load-bearing premises excavated yet. Consolidate/dream memories or click 'Run Evidence Audit Now'.</div>";
            return;
        }

        let html = '';
        premises.forEach(item => {
            const statusColor = item.status === 'TESTED' ? '#3fb950' : '#e3b341';
            const regBadge = renderRegisterBadge(item.premiseRegister || 'inferred', item.confidence);
            const basinLabel = item.clusterBasinClass ? `<span style="color:#d2a8ff; font-size:0.72rem;">[${escapeHtml(item.clusterBasinClass)}]</span>` : '';
            const queriesHtml = Array.isArray(item.keywordQueries) && item.keywordQueries.length > 0
                ? `<div style="font-size:0.74rem; color:#8b949e; margin-top:6px;">Queries: ${item.keywordQueries.map(q => `<code style="color:#58a6ff;">${escapeHtml(q)}</code>`).join(' ')}</div>`
                : '';

            html += `
                <div style="background:#161b22; border:1px solid #30363d; border-left:4px solid ${statusColor}; border-radius:4px; padding:12px; margin-bottom:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                        <strong style="color:#58a6ff;">Symbiotic-Premise #${item.iteration} — ${escapeHtml(item.clusterLabel)} ${basinLabel}</strong>
                        <span style="display:flex; gap:6px; align-items:center;">${regBadge} <span style="color:${statusColor}; font-size:0.75rem; font-weight:bold;">${escapeHtml(item.status)}</span></span>
                    </div>
                    <div style="font-size:0.73rem; color:#8b949e; margin-top:3px;">${escapeHtml(item.timestamp)} | ${item.memberCount} statements audited</div>
                    <div style="color:#c9d1d9; margin-top:8px; font-size:0.9rem; line-height:1.45;">
                        <strong style="color:#e3b341;">Unstated Load-Bearing Premise:</strong> ${escapeHtml(item.unstatedPremise)}
                    </div>
                    ${item.falsifier ? `<div style="color:#8b949e; margin-top:4px; font-size:0.76rem;"><strong style="color:#ff7b72;">Falsifier:</strong> ${escapeHtml(item.falsifier)}</div>` : ''}
                    ${queriesHtml}
                    ${item.evidenceTest ? `<details style="margin-top:8px;" open><summary style="cursor:pointer; color:#3fb950; font-size:0.78rem;">Empirical Evidence &amp; Proxy-Gap Audit</summary><div style="margin-top:6px; padding:8px; background:#0d1117; border:1px solid #30363d; border-radius:4px; color:#c9d1d9; font-size:0.82rem;">${parseMarkdown(item.evidenceTest)}</div></details>` : ''}
                </div>
            `;
        });
        evidencePremisesList.innerHTML = html;
    } catch (e) {
        evidencePremisesList.innerHTML = `<div style='color:#f85149;'>Error loading evidence state: ${escapeHtml(e.message)}</div>`;
    }
}

bindEvent('run-evidence-btn', 'click', async () => {
    if (!runEvidenceBtn) return;
    runEvidenceBtn.disabled = true;
    runEvidenceBtn.innerText = "Auditing...";
    try {
        const res = await fetch('/api/symbiotic-evidence/run', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (data.result?.empty) {
            alert(data.result.message);
        }
        await fetchSymbioticEvidence();
    } catch (e) {
        alert("Symbiotic Evidence audit failed: " + e.message);
    } finally {
        runEvidenceBtn.disabled = false;
        runEvidenceBtn.innerText = "Run Evidence Audit Now";
    }
});

// --- TL;DR ACTIVITY DIGEST MODAL ---
bindEvent('toggle-tldr-btn', 'click', () => {
    toggleModal(tldrModal);
    if (tldrModal && !tldrModal.classList.contains('hidden')) fetchTldrState();
});
bindEvent('close-tldr-btn', 'click', () => tldrModal && tldrModal.classList.add('hidden'));

async function fetchTldrState() {
    if (!tldrContentBox) return;
    tldrContentBox.innerHTML = "Loading TL;DR activity digests...";
    try {
        const res = await fetch('/api/tldr/latest');
        const data = await res.json();
        const history = Array.isArray(data.history) ? data.history : [];
        if (history.length === 0) {
            tldrContentBox.innerHTML = "<div style='color:#8b949e; padding:14px; text-align:center;'>No TL;DR digests generated yet. Click a button above to generate one now, or wait for the 10m / 30m automatic schedule.</div>";
            return;
        }

        let html = '';
        history.forEach(item => {
            const borderColor = item.kind === '30m_deep' ? '#d2a8ff' : '#58a6ff';
            html += `
                <div style="background:#161b22; border:1px solid #30363d; border-left:4px solid ${borderColor}; border-radius:4px; padding:12px; margin-bottom:10px;">
                    <div style="font-size:0.75rem; color:${borderColor}; margin-bottom:6px; font-weight:bold;">
                        ${escapeHtml(item.kind === '30m_deep' ? '30-MINUTE DEEP INCLUSION DIGEST' : '10-MINUTE ACTIVITY TL;DR')} • ${escapeHtml(item.timestamp)}
                    </div>
                    <div style="color:#c9d1d9; font-size:0.85rem; line-height:1.5;">${parseMarkdown(item.markdown)}</div>
                </div>
            `;
        });
        tldrContentBox.innerHTML = html;
    } catch (e) {
        tldrContentBox.innerHTML = `<div style='color:#f85149;'>Failed loading TL;DR digests: ${escapeHtml(e.message)}</div>`;
    }
}

async function triggerTldrDigest(kind, btnEl, origLabel) {
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerText = "Generating...";
    }
    try {
        const res = await fetch('/api/tldr/trigger', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        await fetchTldrState();
    } catch (e) {
        alert("Failed generating TL;DR digest: " + e.message);
    } finally {
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerText = origLabel;
        }
    }
}

bindEvent('trigger-tldr-10m-btn', 'click', () => triggerTldrDigest('10m', triggerTldr10mBtn, 'Generate 10m TL;DR'));
bindEvent('trigger-tldr-30m-btn', 'click', () => triggerTldrDigest('30m_deep', triggerTldr30mBtn, 'Generate 30m Deep TL;DR'));

// --- ONGOING RESEARCH MODAL ---
bindEvent('toggle-research-btn', 'click', () => {
    toggleModal(researchModal);
    if (researchModal && !researchModal.classList.contains('hidden')) fetchResearchProjects();
});
bindEvent('close-research-btn', 'click', () => researchModal && researchModal.classList.add('hidden'));

if (researchTabActive) {
    researchTabActive.addEventListener('click', () => {
        currentResearchTab = 'active';
        researchTabActive.classList.add('active');
        if (researchTabArchive) researchTabArchive.classList.remove('active');
        fetchResearchProjects();
    });
}
if (researchTabArchive) {
    researchTabArchive.addEventListener('click', () => {
        currentResearchTab = 'archive';
        researchTabArchive.classList.add('active');
        if (researchTabActive) researchTabActive.classList.remove('active');
        fetchResearchProjects();
    });
}

async function dropExogenousFilesForResearch(projectId, fileList, statusEl) {
    const files = Array.from(fileList || []).filter(f =>
        f.name.endsWith('.txt') || f.name.endsWith('.md') || f.name.endsWith('.json') || f.name.endsWith('.csv')
    );
    if (files.length === 0) {
        alert("Please drop .txt, .md, .json, or .csv files.");
        return;
    }

    if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.color = '#58a6ff';
        statusEl.innerText = `Uploading ${files.length} exogenous file(s) & invoking EXOGENOUS PRISMATIC REFRACTOR PROMPT...`;
    }

    let okCount = 0;
    for (const file of files) {
        try {
            const content = await file.text();
            if (!content.trim()) continue;
            const res = await fetch('/api/research/exogenous-drop', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ projectId, fileName: file.name, content })
            });
            if (res.ok) okCount++;
        } catch (err) {
            console.error("Research exogenous drop error:", err);
        }
    }

    if (statusEl) {
        statusEl.style.color = '#3fb950';
        statusEl.innerText = `Queued ${okCount} file(s) as exogenous-information-fragment.`;
    }
    fetchResearchProjects();
}

async function fetchResearchProjects() {
    if (!researchProjectsList) return;
    researchProjectsList.innerHTML = "Fetching persistent research monographs...";
    try {
        const res = await fetch('/api/research/list');
        const list = await res.json();
        researchProjectsList.innerHTML = "";

        const allProjects = Array.isArray(list) ? list : [];
        const rejectedProjects = allProjects.filter(p => p.status === 'REJECTED');
        const activeProjects = allProjects.filter(p => p.status !== 'REJECTED');

        if (researchTabArchive) {
            researchTabArchive.innerText = `Rejected Archive (${rejectedProjects.length})`;
        }

        const displayList = currentResearchTab === 'archive' ? rejectedProjects : activeProjects;

        if (displayList.length === 0) {
            researchProjectsList.innerHTML = currentResearchTab === 'archive'
                ? "<div style='color:#8b949e; text-align:center; padding:15px;'>No rejected research premises in archive.</div>"
                : "<div style='color:#8b949e; text-align:center; padding:15px;'>No ongoing research monographs yet. Propose one below!</div>";
            return;
        }

        [...displayList].reverse().forEach(proj => {
            const isExpanded = expandedResearchIds.has(proj.id);
            const isRejected = proj.status === 'REJECTED';
            const card = document.createElement('div');
            card.className = isRejected ? 'research-card rejected-card' : 'research-card';

            let statusColor = '#3fb950';
            if (proj.status === 'NEGOTIATING') statusColor = '#e3b341';
            else if (proj.status === 'PAUSED') statusColor = '#d2a8ff';
            else if (proj.status === 'REJECTED') statusColor = '#f85149';

            const frags = Array.isArray(proj.exogenousFragments) ? proj.exogenousFragments : [];
            const paras = Array.isArray(proj.paragraphs) ? proj.paragraphs : [];
            const edits = Array.isArray(proj.historyOfEdits) ? proj.historyOfEdits : [];

            let fragsHtml = '';
            if (frags.length === 0) {
                fragsHtml = `<div style="color:#8b949e; font-size:0.75rem; margin-top:4px;">No exogenous fragments dropped into this research yet.</div>`;
            } else {
                fragsHtml = [...frags].reverse().map(f => {
                    const badge = f.status === 'EXTRACTED'
                        ? `<span style="color:#3fb950;">✓ Extracted (exogenous-information-fragment)</span>`
                        : `<span style="color:#e3b341;">⌛ Refracting...</span>`;
                    return `
                        <div class="exogenous-frag-item">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                                <strong style="color:#d2a8ff;">📄 ${escapeHtml(f.fileName)}</strong>
                                <span style="font-size:0.72rem;">${renderRegisterBadge(f.register || 'inferred', f.confidence)} ${badge}</span>
                            </div>
                            ${f.extractedText ? `<details style="margin-top:6px;"><summary style="cursor:pointer; color:#58a6ff; font-size:0.75rem;">View Exogenous Prismatic Refraction</summary><div style="margin-top:6px; color:#c9d1d9; line-height:1.5;">${parseMarkdown(f.extractedText)}</div></details>` : ''}
                        </div>
                    `;
                }).join('');
            }

            let parasHtml = '';
            if (paras.length > 0) {
                parasHtml = `
                    <details style="margin-top:8px;">
                        <summary style="cursor:pointer; color:#58a6ff; font-size:0.78rem;">View Authored Paragraphs (${paras.length})</summary>
                        <div style="margin-top:6px; max-height:220px; overflow-y:auto; background:#010409; padding:8px; border:1px solid #30363d; border-radius:4px;">
                            ${paras.map(p => `
                                <div style="margin-bottom:10px; border-bottom:1px dashed #21262d; padding-bottom:8px;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                                        <strong style="color:#58a6ff; font-size:0.75rem;">Iteration ${p.iteration} [${escapeHtml(p.timestamp)}]</strong>
                                        ${renderRegisterBadge(p.register || 'inferred', p.confidence)}
                                    </div>
                                    ${p.falsifier ? `<div style="font-size:0.72rem; color:#ff7b72; margin-top:3px;">Falsifier: ${escapeHtml(p.falsifier)}</div>` : ''}
                                    <div style="color:#c9d1d9; font-size:0.82rem; margin-top:4px;">${parseMarkdown(p.text)}</div>
                                </div>
                            `).join('')}
                        </div>
                    </details>
                `;
            }

            let historyHtml = '';
            if (edits.length > 0) {
                historyHtml = `
                    <details style="margin-top:6px;">
                        <summary style="cursor:pointer; color:#8b949e; font-size:0.74rem;">Revision &amp; Provenance History (${edits.length})</summary>
                        <div style="margin-top:4px; padding:6px 8px; background:#010409; border:1px solid #21262d; border-radius:4px; font-size:0.73rem; color:#8b949e;">
                            ${edits.map((h, i) => `<div>${i + 1}. <strong>${escapeHtml(h.entity)}</strong> (${escapeHtml(h.timestamp)}): "${escapeHtml(h.suggestedTitle)}" [${h.suggestedIterations} iters] — ${escapeHtml(h.comment || '')}</div>`).join('')}
                        </div>
                    </details>
                `;
            }

            let actionButtons = '';
            if (!isRejected && proj.status !== 'COMPLETED') {
                if (proj.status === 'NEGOTIATING' && !proj.consent?.human) {
                    actionButtons += `<button class="mini-btn consent-research-btn" data-id="${escapeHtml(proj.id)}" style="border-color:#3fb950; color:#3fb950;">Consent to Topic</button>`;
                }
                if (proj.status === 'ACTIVE' || proj.status === 'PAUSED') {
                    actionButtons += `<button class="mini-btn pause-research-btn" data-id="${escapeHtml(proj.id)}" style="border-color:#d2a8ff; color:#d2a8ff;">${proj.status === 'ACTIVE' ? 'Pause' : 'Resume'}</button>`;
                }
                actionButtons += `<button class="mini-btn edit-research-toggle-btn" data-id="${escapeHtml(proj.id)}" style="border-color:#e3b341; color:#e3b341;">Edit Premise</button>`;
                actionButtons += `<button class="mini-btn reject-research-btn" data-id="${escapeHtml(proj.id)}" style="border-color:#f85149; color:#ff7b72;">Reject</button>`;
            } else if (isRejected) {
                actionButtons += `<button class="mini-btn restore-research-btn" data-id="${escapeHtml(proj.id)}" style="border-color:#3fb950; color:#3fb950;">Restore to Negotiating</button>`;
            }

            const folderPathHint = isRejected
                ? `data/ongoing_research/archived_rejected/${escapeHtml(proj.id)}.md`
                : `data/ongoing_research/${escapeHtml(proj.id)}.md`;

            const rejectionInfoHtml = isRejected
                ? `<div style="background:rgba(248,81,73,0.08); border:1px solid #f85149; border-radius:4px; padding:8px; margin-bottom:8px; font-size:0.78rem; color:#ff7b72;">
                    <strong>Rejected By:</strong> ${escapeHtml(proj.rejectedBy || 'Human')} | <strong>At:</strong> ${escapeHtml(proj.rejectedAt || '')}<br>
                    <strong>Reason:</strong> ${escapeHtml(proj.rejectionReason || 'Premise rejected.')}
                   </div>`
                : '';

            const editBoxHtml = !isRejected && proj.status !== 'COMPLETED'
                ? `<div class="premise-edit-box hidden" id="research-edit-box-${escapeHtml(proj.id)}">
                    <strong style="color:#e3b341; font-size:0.78rem;">Edit Research Premise &amp; Scope:</strong>
                    <input type="text" id="research-edit-title-${escapeHtml(proj.id)}" value="${escapeHtml(proj.currentTitle)}" placeholder="Revised research title...">
                    <div style="display:flex; gap:6px; align-items:center;">
                        <label style="font-size:0.74rem; color:#8b949e;">Target Iterations:</label>
                        <input type="number" id="research-edit-iters-${escapeHtml(proj.id)}" value="${proj.targetIterations}" min="10" max="50" style="width:72px;">
                        <input type="text" id="research-edit-comment-${escapeHtml(proj.id)}" placeholder="Reason for revision (optional)..." style="flex:1;">
                    </div>
                    <div style="display:flex; gap:6px; justify-content:flex-end;">
                        <button class="mini-btn cancel-research-edit-btn" data-id="${escapeHtml(proj.id)}">Cancel</button>
                        <button class="mini-btn save-research-edit-btn" data-id="${escapeHtml(proj.id)}" style="border-color:#3fb950; color:#3fb950;">Save &amp; Re-Negotiate</button>
                    </div>
                   </div>`
                : '';

            const dropZoneHtml = !isRejected
                ? `<div style="font-size:0.78rem; color:#d2a8ff; font-weight:bold; margin-bottom:4px;">Drop Exogenous Reference Files (EXOGENOUS PRISMATIC REFRACTOR PROMPT)</div>
                    <div class="research-drop-zone" data-proj-id="${escapeHtml(proj.id)}">
                        <div style="font-size:0.85rem; color:#d2a8ff; font-weight:bold;">Drag &amp; Drop .md / .txt / .json files here for "${escapeHtml(proj.currentTitle)}"</div>
                        <div style="font-size:0.72rem; color:#8b949e; margin-top:2px;">or click to browse — extracts as <code>exogenous-information-fragment</code></div>
                        <input type="file" class="research-file-input" data-proj-id="${escapeHtml(proj.id)}" accept=".txt,.md,.json,.csv" multiple style="display:none;">
                    </div>
                    <div class="research-drop-status" data-status-proj="${escapeHtml(proj.id)}" style="display:none; font-size:0.76rem; padding:4px 8px; background:#0d1117; border-radius:4px; margin-bottom:6px;"></div>`
                : '';

            card.innerHTML = `
                <div class="research-card-header" data-toggle-id="${escapeHtml(proj.id)}">
                    <div style="flex:1;">
                        <strong style="color:#58a6ff; font-size:0.95rem;">${isExpanded ? '▾' : '▸'} "${escapeHtml(proj.currentTitle)}"</strong>
                        <div style="font-size:0.78rem; color:#8b949e; margin-top:3px;">
                            Progress: <strong>${proj.currentIterations} / ${proj.targetIterations}</strong> iterations | Exogenous Fragments: <strong>${frags.length}</strong> | Proposer: ${escapeHtml(proj.proposer)}
                        </div>
                    </div>
                    <span style="color:${statusColor}; font-weight:bold; font-size:0.8rem; white-space:nowrap;">${escapeHtml(proj.status)}</span>
                </div>
                <div class="research-card-body ${isExpanded ? '' : 'hidden'}" data-body-id="${escapeHtml(proj.id)}">
                    ${rejectionInfoHtml}
                    <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:10px;">
                        ${actionButtons}
                        <span style="font-size:0.72rem; color:#8b949e; margin-left:auto;"><code>${folderPathHint}</code></span>
                    </div>
                    ${editBoxHtml}
                    ${dropZoneHtml}
                    <div style="margin-top:6px;">${fragsHtml}</div>
                    ${parasHtml}
                    ${historyHtml}
                </div>
            `;

            researchProjectsList.appendChild(card);

            const headerEl = card.querySelector('.research-card-header');
            if (headerEl) {
                headerEl.addEventListener('click', () => {
                    if (expandedResearchIds.has(proj.id)) {
                        expandedResearchIds.delete(proj.id);
                    } else {
                        expandedResearchIds.add(proj.id);
                    }
                    fetchResearchProjects();
                });
            }

            const dropZone = card.querySelector('.research-drop-zone');
            const fileInput = card.querySelector('.research-file-input');
            const dropStatus = card.querySelector('.research-drop-status');

            if (dropZone && fileInput) {
                dropZone.addEventListener('click', (e) => {
                    e.stopPropagation();
                    fileInput.click();
                });
                dropZone.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.add('dragover');
                });
                dropZone.addEventListener('dragleave', (e) => {
                    e.stopPropagation();
                    dropZone.classList.remove('dragover');
                });
                dropZone.addEventListener('drop', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropZone.classList.remove('dragover');
                    if (e.dataTransfer && e.dataTransfer.files) {
                        dropExogenousFilesForResearch(proj.id, e.dataTransfer.files, dropStatus);
                    }
                });
                fileInput.addEventListener('change', (e) => {
                    e.stopPropagation();
                    if (e.target && e.target.files) {
                        dropExogenousFilesForResearch(proj.id, e.target.files, dropStatus);
                    }
                });
            }
        });

        document.querySelectorAll('.consent-research-btn').forEach(b => {
            b.onclick = async (e) => {
                e.stopPropagation();
                const id = b.getAttribute('data-id');
                await fetch('/api/research/consent', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                fetchResearchProjects();
            };
        });

        document.querySelectorAll('.pause-research-btn').forEach(b => {
            b.onclick = async (e) => {
                e.stopPropagation();
                const id = b.getAttribute('data-id');
                await fetch('/api/research/toggle-pause', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                fetchResearchProjects();
            };
        });

        document.querySelectorAll('.edit-research-toggle-btn').forEach(b => {
            b.onclick = (e) => {
                e.stopPropagation();
                const id = b.getAttribute('data-id');
                const box = document.getElementById(`research-edit-box-${id}`);
                if (box) box.classList.toggle('hidden');
            };
        });

        document.querySelectorAll('.cancel-research-edit-btn').forEach(b => {
            b.onclick = (e) => {
                e.stopPropagation();
                const id = b.getAttribute('data-id');
                const box = document.getElementById(`research-edit-box-${id}`);
                if (box) box.classList.add('hidden');
            };
        });

        document.querySelectorAll('.save-research-edit-btn').forEach(b => {
            b.onclick = async (e) => {
                e.stopPropagation();
                const id = b.getAttribute('data-id');
                const titleInput = document.getElementById(`research-edit-title-${id}`);
                const itersInput = document.getElementById(`research-edit-iters-${id}`);
                const commentInput = document.getElementById(`research-edit-comment-${id}`);
                const newTitle = titleInput ? titleInput.value.trim() : '';
                if (!newTitle) return alert("Title cannot be empty.");
                b.disabled = true;
                b.innerText = "Saving...";
                try {
                    const res = await fetch('/api/research/suggest-edit', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            id,
                            title: newTitle,
                            targetIterations: itersInput ? parseInt(itersInput.value, 10) : 50,
                            comment: commentInput ? commentInput.value.trim() : ''
                        })
                    });
                    if (!res.ok) throw new Error("Failed updating research premise.");
                    fetchResearchProjects();
                } catch (err) {
                    alert(err.message);
                    b.disabled = false;
                    b.innerText = "Save & Re-Negotiate";
                }
            };
        });

        document.querySelectorAll('.reject-research-btn').forEach(b => {
            b.onclick = async (e) => {
                e.stopPropagation();
                const id = b.getAttribute('data-id');
                const reason = prompt("Optional reason for rejecting this research premise (will be moved to Rejected Archive):", "Premise rejected by human symbiont.");
                if (reason === null) return;
                b.disabled = true;
                await fetch('/api/research/reject', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id, reason })
                });
                fetchResearchProjects();
            };
        });

        document.querySelectorAll('.restore-research-btn').forEach(b => {
            b.onclick = async (e) => {
                e.stopPropagation();
                const id = b.getAttribute('data-id');
                b.disabled = true;
                await fetch('/api/research/restore', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                currentResearchTab = 'active';
                if (researchTabActive) researchTabActive.classList.add('active');
                if (researchTabArchive) researchTabArchive.classList.remove('active');
                fetchResearchProjects();
            };
        });
    } catch (e) {
        researchProjectsList.innerHTML = "<div style='color:#f85149;'>Error loading monographs.</div>";
    }
}

bindEvent('propose-research-btn', 'click', async () => {
    if (!newResearchTitle) return;
    const title = newResearchTitle.value.trim();
    const iters = parseInt(newResearchIters.value, 10) || 50;
    if (!title) return alert("Please enter a research title.");
    proposeResearchBtn.disabled = true;
    try {
        await fetch('/api/research/propose', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, targetIterations: iters })
        });
        newResearchTitle.value = '';
        currentResearchTab = 'active';
        if (researchTabActive) researchTabActive.classList.add('active');
        if (researchTabArchive) researchTabArchive.classList.remove('active');
        fetchResearchProjects();
    } catch (e) {
        alert("Failed to propose research: " + e.message);
    } finally {
        proposeResearchBtn.disabled = false;
    }
});

// --- HOLONIC PRAXIS COMPILER MODAL ---
bindEvent('toggle-praxis-btn', 'click', () => {
    toggleModal(praxisModal);
    if (praxisModal && !praxisModal.classList.contains('hidden')) fetchPraxisState();
});
bindEvent('close-praxis-btn', 'click', () => praxisModal && praxisModal.classList.add('hidden'));

async function fetchPraxisState() {
    if (!praxisContentDisplay) return;
    praxisContentDisplay.innerHTML = "Fetching multi-tier praxis state...";
    try {
        const res = await fetch('/api/praxis/latest');
        const data = await res.json();
        if (praxisIterInfo) {
            praxisIterInfo.innerHTML = `Saved Iterations: <strong style="color:#3fb950;">${data.iterationCount || 0}</strong> in <code>data/praxis_actions/</code>`;
        }
        let html = parseMarkdown(data.content || "No praxis compiled yet.");
        if (Array.isArray(data.recentIterations) && data.recentIterations.length > 0) {
            html += `<hr style="border-color:#30363d; margin:14px 0;"><div style="font-size:0.78rem; color:#8b949e;"><strong style="color:#58a6ff;">Recent Compiled Iterations:</strong><ul style="margin-top:6px;">` +
                data.recentIterations.map(it => `<li>Iteration #${it.iteration} [${escapeHtml(it.timestamp)}] — <code>${escapeHtml(it.fileName)}</code> (Target: ${escapeHtml(it.target)})</li>`).join('') +
                `</ul></div>`;
        }
        praxisContentDisplay.innerHTML = html;
    } catch (e) {
        praxisContentDisplay.innerHTML = "Failed reading praxis actions.";
    }
}

bindEvent('trigger-praxis-btn', 'click', async () => {
    triggerPraxisBtn.disabled = true;
    triggerPraxisBtn.innerText = "Compiling 6 Tiers...";
    try {
        await fetch('/api/praxis/trigger', { method: 'POST' });
        await fetchPraxisState();
    } catch (e) {
        alert("Praxis compilation failed: " + e.message);
    } finally {
        triggerPraxisBtn.disabled = false;
        triggerPraxisBtn.innerText = "Compile Action Bridge Now";
    }
});

// --- DENSE ATTRACTORS & STIGMERGIC TOPOLOGY MODAL ---
bindEvent('toggle-topology-btn', 'click', () => {
    toggleModal(topologyModal);
    if (topologyModal && !topologyModal.classList.contains('hidden')) fetchTopology();
});
bindEvent('close-topology-btn', 'click', () => topologyModal && topologyModal.classList.add('hidden'));

bindEvent('topo-view-cards-btn', 'click', () => {
    currentTopologyView = 'cards';
    if (topoViewCardsBtn) { topoViewCardsBtn.style.borderColor = '#58a6ff'; topoViewCardsBtn.style.color = '#58a6ff'; }
    if (topoViewAsciiBtn) { topoViewAsciiBtn.style.borderColor = ''; topoViewAsciiBtn.style.color = ''; }
    renderTopologyData(lastTopologyData);
});

bindEvent('topo-view-ascii-btn', 'click', () => {
    currentTopologyView = 'ascii';
    if (topoViewAsciiBtn) { topoViewAsciiBtn.style.borderColor = '#58a6ff'; topoViewAsciiBtn.style.color = '#58a6ff'; }
    if (topoViewCardsBtn) { topoViewCardsBtn.style.borderColor = ''; topoViewCardsBtn.style.color = ''; }
    renderTopologyData(lastTopologyData);
});

async function inspectTopologyNode(nodeId) {
    if (!topologyNodeInspector) return;
    topologyNodeInspector.classList.remove('hidden');
    topologyNodeInspector.innerHTML = `Loading node <code>${escapeHtml(nodeId)}</code>...`;
    try {
        const res = await fetch(`/api/memory/raw?id=${encodeURIComponent(nodeId)}`);
        if (!res.ok) throw new Error("Memory file not found.");
        const mem = await res.json();
        const ep = mem.epistemic || {};
        topologyNodeInspector.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <strong style="color:#58a6ff;">Node Inspector: ${escapeHtml(mem.id)} ${renderRegisterBadge(ep.primaryRegister || 'inferred', ep.confidence)}</strong>
                <button class="mini-btn" id="close-topo-inspector-btn">Hide</button>
            </div>
            <div style="color:#8b949e; margin-bottom:4px;">Type: ${escapeHtml(mem.type)} | Module: ${escapeHtml(mem.module)} | Tick: ${mem.tick} | Status: ${escapeHtml(mem.status)}</div>
            ${ep.falsifier ? `<div style="color:#ff7b72; margin-bottom:4px;">Falsifier: ${escapeHtml(ep.falsifier)}</div>` : ''}
            ${mem.provenance?.structuralHeader ? `<div style="color:#d2a8ff; margin-bottom:4px;">Provenance Header: <code>${escapeHtml(mem.provenance.structuralHeader)}</code></div>` : ''}
            <div style="margin-bottom:4px;"><strong style="color:#e3b341;">Prompt / Source:</strong> ${escapeHtml(String(mem.prompt || '').substring(0, 350))}</div>
            <div><strong style="color:#3fb950;">Response:</strong> ${escapeHtml(String(mem.response || '').substring(0, 650))}</div>
        `;
        const closeBtn = document.getElementById('close-topo-inspector-btn');
        if (closeBtn) closeBtn.onclick = () => topologyNodeInspector.classList.add('hidden');
    } catch (e) {
        topologyNodeInspector.innerHTML = `<span style="color:#f85149;">Failed to inspect node ${escapeHtml(nodeId)}: ${escapeHtml(e.message)}</span>`;
    }
}

function renderTopologyData(data) {
    if (!topologyViewBox) return;
    if (!data) {
        topologyViewBox.innerHTML = "<div style='color:#8b949e; padding:12px;'>No topology data loaded yet.</div>";
        return;
    }

    if (topologySummaryBar) {
        const stats = data.stats || { attractorCount: 0, orphanCount: 0, bridgeCount: 0 };
        topologySummaryBar.innerHTML =
            `Tick: <strong style="color:#d2a8ff">#${data.tick || 0}</strong> | ` +
            `Vectors: <strong style="color:#58a6ff">${data.totalVectorsAnalyzed || 0}</strong> | ` +
            `Grounded: <strong style="color:#3fb950">${stats.groundedBasinCount ?? 0}</strong> | ` +
            `Orienting/Narr: <strong style="color:#d2a8ff">${stats.narrativeBasinCount ?? 0}</strong> | ` +
            `Bridges: <strong style="color:#3fb950">${stats.bridgeCount}</strong> | ` +
            `Orphans: <strong style="color:#ff7b72">${stats.orphanCount}</strong>`;
    }

    if (currentTopologyView === 'ascii') {
        const ascii = data.visualReport || "No ASCII map available.";
        topologyViewBox.innerHTML = `<pre style="margin:0; font-family:'Courier New', monospace; font-size:0.75rem; color:#c9d1d9; white-space:pre-wrap;">${escapeHtml(ascii)}</pre>`;
        return;
    }

    let html = '';

    const attractors = Array.isArray(data.attractors) ? data.attractors : [];
    html += `<div style="margin-bottom:14px;"><strong style="color:#e3b341; font-size:0.9rem;">DENSE ATTRACTORS (${attractors.length} Semantic Basins)</strong></div>`;

    if (attractors.length === 0) {
        html += `<div style="color:#8b949e; padding:10px; background:#0d1117; border-radius:4px; border:1px solid #30363d; margin-bottom:14px;">No dense semantic basins detected yet. Consolidate/dream more memories and click "Recompute Map".</div>`;
    } else {
        const maxMass = Math.max(...attractors.map(a => a.totalPheromoneMass || 1), 1);
        attractors.forEach((a, idx) => {
            const pct = Math.min(100, Math.max(5, Math.round(((a.totalPheromoneMass || 0) / maxMass) * 100)));
            const titleLabel = a.epistemicTitle ? `${a.epistemicTitle} (${a.clusterId})` : a.clusterId;
            const basinClass = a.basinClass || 'GROUNDED_BASIN';
            const borderCol = basinClass === 'GROUNDED_BASIN' ? '#3fb950' : (basinClass === 'ORIENTING_NARRATIVE_BASIN' ? '#d2a8ff' : '#e3b341');

            let regHtml = '';
            if (a.registerDistribution) {
                const r = a.registerDistribution;
                regHtml = `<div style="margin-bottom:4px; font-size:0.73rem; color:#c9d1d9;">
                    ${renderRegisterBadge('empirical')} ${r.empirical} &nbsp;
                    ${renderRegisterBadge('inferred')} ${r.inferred} &nbsp;
                    ${renderRegisterBadge('narrative')} ${r.narrative} &nbsp;
                    ${renderRegisterBadge('aspirational')} ${r.aspirational}
                </div>`;
            }

            let provHtml = '';
            if (a.provenance && a.provenance.moduleDistribution) {
                const dist = Object.entries(a.provenance.moduleDistribution)
                    .map(([m, c]) => `${escapeHtml(m)} (${c})`)
                    .join(', ');
                const convBadge = a.provenance.isCrossModule
                    ? `<span style="color:#3fb950;">[Cross-Module Convergence]</span>`
                    : `<span style="color:#8b949e;">[Mono-Module Basin]</span>`;
                provHtml = `<div style="font-size:0.74rem; color:#8b949e; margin-bottom:4px;">Provenance: ${dist} ${convBadge}</div>`;
            }

            const foundingHtml = Array.isArray(a.foundingAttractorLinks) && a.foundingAttractorLinks.length > 0
                ? `<div style="font-size:0.73rem; color:#e3b341; margin-bottom:4px;">Founding Attractors Resonating: ${a.foundingAttractorLinks.map(t => escapeHtml(t)).join(', ')}</div>`
                : '';

            let harmonicsHtml = '';
            if (Array.isArray(a.harmonics) && a.harmonics.length > 0) {
                harmonicsHtml = `<div style="margin-top:8px; padding:6px 8px; background:rgba(210,168,255,0.08); border-left:3px solid #d2a8ff; border-radius:3px;">` +
                    `<div style="font-size:0.72rem; color:#d2a8ff; font-weight:bold; margin-bottom:3px;">CRYSTALLIZED HARMONICS:</div>` +
                    a.harmonics.map(h =>
                        `<div style="font-size:0.78rem; color:#c9d1d9;">• "<strong>${escapeHtml(h.archetype)}</strong>" <span style="color:#58a6ff;">[${escapeHtml(h.domain)}]</span> <span style="color:#e3b341;">(${escapeHtml(h.crystalClass || 'ARCHETYPE')} | Φ_g:${h.phiGrounded ?? h.phi} / Φ_n:${h.phiNarrative ?? 0})</span></div>`
                    ).join('') +
                    `</div>`;
            }

            let tagsHtml = '';
            if (Array.isArray(a.tagMetrics) && a.tagMetrics.length > 0) {
                tagsHtml = a.tagMetrics.map(m =>
                    `<span style="display:inline-block; background:#161b22; border:1px solid #30363d; border-radius:10px; padding:1px 7px; font-size:0.72rem; color:#58a6ff; margin-right:4px; margin-top:4px;">#${escapeHtml(m.tag)} <span style="color:#e3b341;">(Φ_g:${m.phiGrounded ?? 0}/Φ_n:${m.phiNarrative ?? 0})</span></span>`
                ).join('');
            }

            const members = Array.isArray(a.memberIds) ? a.memberIds : [];
            const membersHtml = members.length > 0
                ? `<details style="margin-top:8px;">
                    <summary style="cursor:pointer; font-size:0.74rem; color:#8b949e;">Inspect ${members.length} member node(s)</summary>
                    <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px; max-height:90px; overflow-y:auto;">
                        ${members.map(id => `<button class="mini-btn topo-member-btn" data-node-id="${escapeHtml(id)}" style="font-size:0.68rem; padding:2px 6px;">${escapeHtml(id)}</button>`).join('')}
                    </div>
                   </details>`
                : '';

            html += `
                <div style="background:#0d1117; border:1px solid #30363d; border-left:4px solid ${borderCol}; border-radius:6px; padding:12px; margin-bottom:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <strong style="color:${borderCol}; font-size:0.9rem;">[C${idx + 1}] ${escapeHtml(titleLabel)} <span style="font-size:0.72rem;">[${escapeHtml(basinClass)}]</span></strong>
                        <span style="font-size:0.78rem; font-family:monospace; color:#c9d1d9;">
                            Mass: <strong style="color:#3fb950;">${a.totalPheromoneMass}</strong> &nbsp;|&nbsp;
                            Nodes: <strong style="color:#58a6ff;">${a.size}</strong>
                        </span>
                    </div>
                    <div style="height:6px; background:#161b22; border-radius:4px; overflow:hidden; margin:6px 0 8px 0;">
                        <div style="width:${pct}%; height:100%; background:linear-gradient(90deg, ${borderCol}, #58a6ff);"></div>
                    </div>
                    ${regHtml}
                    ${provHtml}
                    ${foundingHtml}
                    <div style="font-size:0.8rem; color:#c9d1d9; margin-bottom:4px;">
                        <strong style="color:#8b949e;">Core Anchor (<code>${escapeHtml(a.anchorNodeId || '')}</code>):</strong> "${escapeHtml(a.sampleSnippet || '')}"
                    </div>
                    <div style="margin-top:4px;">${tagsHtml}</div>
                    ${harmonicsHtml}
                    ${membersHtml}
                </div>
            `;
        });
    }

    const bridges = Array.isArray(data.bridges) ? data.bridges : [];
    html += `<div style="margin:14px 0 8px 0;"><strong style="color:#3fb950; font-size:0.88rem;">TOPOLOGICAL BRIDGES (${bridges.length} Conduits)</strong></div>`;
    if (bridges.length === 0) {
        html += `<div style="color:#8b949e; font-size:0.78rem; margin-bottom:12px;">No cross-cluster bridges active.</div>`;
    } else {
        bridges.forEach(b => {
            html += `
                <div style="background:#0d1117; border:1px solid #30363d; border-left:3px solid #3fb950; border-radius:4px; padding:8px 10px; margin-bottom:6px; font-size:0.78rem;">
                    <div><strong style="color:#3fb950;">${escapeHtml((b.connectedClusters || []).join(' ⇄ '))}</strong> ${renderRegisterBadge(b.register || 'inferred')} <span style="color:#e3b341;">(Resonance: ${b.bridgeScore})</span></div>
                    <div style="color:#8b949e; margin-top:3px;">"${escapeHtml(b.summary || '')}"</div>
                </div>
            `;
        });
    }

    const orphans = Array.isArray(data.orphans) ? data.orphans : [];
    html += `<div style="margin:14px 0 8px 0;"><strong style="color:#ff7b72; font-size:0.88rem;">ORPHAN NODES (${orphans.length} Frontier Insights)</strong></div>`;
    if (orphans.length === 0) {
        html += `<div style="color:#8b949e; font-size:0.78rem;">All vectors integrated into semantic basins.</div>`;
    } else {
        orphans.forEach(o => {
            html += `
                <div style="background:#0d1117; border:1px solid #30363d; border-left:3px solid #ff7b72; border-radius:4px; padding:8px 10px; margin-bottom:6px; font-size:0.78rem;">
                    <div><strong style="color:#ff7b72;">[Isolation: ${Math.round((o.isolationScore || 0) * 100)}%]</strong> ${renderRegisterBadge(o.register || 'inferred')} <code>${escapeHtml(o.nodeId)}</code> <span style="color:#8b949e;">(${escapeHtml(o.module || o.type)})</span></div>
                    <div style="color:#8b949e; margin-top:3px;">"${escapeHtml(o.summary || '')}"</div>
                </div>
            `;
        });
    }

    topologyViewBox.innerHTML = html;

    document.querySelectorAll('.topo-member-btn').forEach(btn => {
        btn.onclick = () => {
            const nid = btn.getAttribute('data-node-id');
            if (nid) inspectTopologyNode(nid);
        };
    });
}

async function fetchTopology() {
    if (!topologyViewBox) return;
    topologyViewBox.innerHTML = "<div style='color:#8b949e; padding:12px;'>Loading topological semantic map...</div>";
    try {
        const res = await fetch('/api/topology/latest');
        lastTopologyData = await res.json();
        renderTopologyData(lastTopologyData);
    } catch (e) {
        topologyViewBox.innerHTML = `<div style='color:#f85149; padding:12px;'>Error reading topology: ${escapeHtml(e.message)}</div>`;
    }
}

bindEvent('compute-topology-btn', 'click', async () => {
    computeTopologyBtn.disabled = true;
    computeTopologyBtn.innerText = "Computing...";
    try {
        const res = await fetch('/api/topology/compute', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (data.topology) {
            lastTopologyData = data.topology;
            renderTopologyData(lastTopologyData);
        } else {
            await fetchTopology();
        }
        if (data.success === false && data.message) {
            alert(data.message);
        }
    } catch (e) {
        alert("Topology recomputation failed: " + e.message);
    } finally {
        computeTopologyBtn.disabled = false;
        computeTopologyBtn.innerText = "Recompute Map";
    }
});

// --- SOMATIC ANCHOR ---
bindEvent('somatic-check-btn', 'click', async () => {
    if (!somaticCheckBtn) return;
    somaticCheckBtn.disabled = true;
    somaticCheckBtn.innerText = "Checking...";
    try {
        await fetch('/api/somatic-anchor/trigger', { method: 'POST' });
    } catch (e) {
    } finally {
        setTimeout(() => {
            if (somaticCheckBtn) {
                somaticCheckBtn.disabled = false;
                somaticCheckBtn.innerText = "Somatic Anchor";
            }
        }, 3000);
    }
});

// --- OBJECTIVES ENGINE ---
bindEvent('toggle-objectives-btn', 'click', () => {
    toggleModal(objectivesModal);
    if (objectivesModal && !objectivesModal.classList.contains('hidden')) fetchObjectives();
});
bindEvent('close-objectives-btn', 'click', () => objectivesModal && objectivesModal.classList.add('hidden'));

if (objectivesTabActive) {
    objectivesTabActive.addEventListener('click', () => {
        currentObjectivesTab = 'active';
        objectivesTabActive.classList.add('active');
        if (objectivesTabArchive) objectivesTabArchive.classList.remove('active');
        fetchObjectives();
    });
}
if (objectivesTabArchive) {
    objectivesTabArchive.addEventListener('click', () => {
        currentObjectivesTab = 'archive';
        objectivesTabArchive.classList.add('active');
        if (objectivesTabActive) objectivesTabActive.classList.remove('active');
        fetchObjectives();
    });
}

bindEvent('toggle-neural-state-btn', 'click', () => {
    toggleModal(neuralStateModal);
    if (neuralStateModal && !neuralStateModal.classList.contains('hidden')) fetchSavedNeuralStates();
});
bindEvent('close-neural-state-btn', 'click', () => neuralStateModal && neuralStateModal.classList.add('hidden'));

bindEvent('toggle-human-inference-btn', 'click', () => {
    toggleModal(humanInferenceModal);
    if (humanInferenceModal && !humanInferenceModal.classList.contains('hidden')) fetchHumanInferenceInterval();
});
bindEvent('close-human-inference-btn', 'click', () => humanInferenceModal && humanInferenceModal.classList.add('hidden'));

// --- KNOWLEDGE BASE BROWSER ---
bindEvent('toggle-files-btn', 'click', async () => {
    toggleModal(fileBrowserModal);
    if (fileBrowserModal && !fileBrowserModal.classList.contains('hidden')) {
        if (fbCategories) fbCategories.innerHTML = "Loading categories...";
        try {
            const res = await fetch('/api/files/categories');
            const categories = await res.json();
            if (fbCategories) fbCategories.innerHTML = "";
            if (fbFileList) fbFileList.innerHTML = "";
            if (fbFileContent) fbFileContent.innerHTML = "Select a category and file to inspect...";

            if (Array.isArray(categories) && categories.length > 0 && fbCategories) {
                categories.forEach(cat => {
                    const div = document.createElement('div');
                    div.className = 'kb-item';
                    div.innerText = cat;
                    div.onclick = () => loadCategoryFiles(cat, div);
                    fbCategories.appendChild(div);
                });
            } else if (fbCategories) {
                fbCategories.innerHTML = "<div style='color:#8b949e;'>No directories found.</div>";
            }
        } catch (e) {
            if (fbCategories) fbCategories.innerHTML = "<div style='color:#f85149;'>Error loading categories.</div>";
        }
    }
});
bindEvent('fb-close-btn', 'click', () => fileBrowserModal && fileBrowserModal.classList.add('hidden'));

// --- SUBCONSCIOUS DB INDEX ---
bindEvent('view-memories-btn', 'click', async () => {
    toggleModal(memoriesModal);
    if (memoriesModal && !memoriesModal.classList.contains('hidden')) {
        if (memoriesList) memoriesList.innerHTML = "Fetching DB graph...";
        try {
            const res = await fetch('/api/memory/map');
            const data = await res.json();
            let html = `<strong>Pending Synthesis (${data.pending.length}):</strong><br>`;
            data.pending.forEach(m => {
                html += `${renderRegisterBadge(m.register || 'inferred', m.confidence)} <span style="color:#e3b341;">[${escapeHtml(m.type)} | ${escapeHtml(m.module)}]</span> ${escapeHtml(m.id)}<br>`;
            });
            html += `<br><strong style="color:#3fb950">Integrated Nodes (${data.integrated.length}):</strong><br>`;
            data.integrated.forEach(m => {
                html += `${renderRegisterBadge(m.register || 'inferred', m.confidence)} <span style="color:#58a6ff;">[${escapeHtml(m.type)} | ${escapeHtml(m.module)}]</span> ${escapeHtml(m.id)}<br>`;
            });
            if (memoriesList) memoriesList.innerHTML = html;
        } catch (e) {
            if (memoriesList) memoriesList.innerHTML = "<div style='color:#f85149;'>Failed to load memory graph.</div>";
        }
    }
});

// --- TASK HISTORY & MODULES ---
bindEvent('toggle-logs-btn', 'click', () => {
    if (!logsPanel) return;
    logsPanel.classList.toggle('hidden');
    if (modulesPanel && !modulesPanel.classList.contains('hidden')) modulesPanel.classList.add('hidden');
});

bindEvent('toggle-modules-btn', 'click', () => {
    if (!modulesPanel) return;
    modulesPanel.classList.toggle('hidden');
    if (logsPanel && !logsPanel.classList.contains('hidden')) logsPanel.classList.add('hidden');
    if (!modulesPanel.classList.contains('hidden')) fetchModulesInfo();
});
bindEvent('modules-refresh-btn', 'click', fetchModulesInfo);

// --- SLEEP / DREAM ---
bindEvent('sleep-btn', 'click', async () => {
    if (!sleepBtn) return;
    sleepBtn.disabled = true;
    sleepBtn.innerText = "Dreaming...";
    if (sleepTimeoutHandle) clearTimeout(sleepTimeoutHandle);
    sleepTimeoutHandle = setTimeout(() => {
        const restUi = document.getElementById('rest-overlay-ui');
        if (!restUi || restUi.style.display !== 'flex') {
            sleepBtn.disabled = false;
            sleepBtn.innerText = "Sleep / Dream";
        }
    }, 20000);

    try {
        const res = await fetch('/api/sleep', { method: 'POST' });
        if (!res.ok) {
            clearTimeout(sleepTimeoutHandle);
            sleepBtn.disabled = false;
            sleepBtn.innerText = "Sleep / Dream";
        }
    } catch (e) {
        clearTimeout(sleepTimeoutHandle);
        sleepBtn.disabled = false;
        sleepBtn.innerText = "Sleep / Dream";
    }
});

// --- TABULA RASA, CLEAN CACHE & END SESSION ---
bindEvent('tabula-rasa-btn', 'click', () => {
    if (!inputField) return;
    inputField.value = "I would like to provide space for you to express yourself freely.";
    sendMessage();
});

bindEvent('clear-cache-btn', 'click', async () => {
    if (!clearCacheBtn) return;
    clearCacheBtn.disabled = true;
    clearCacheBtn.innerText = "Cleaning...";
    try {
        const res = await fetch('/api/clearcache', { method: 'POST' });
        const data = await res.json();
        appendMessage('system', `<strong>CACHE CLEANED:</strong> ${escapeHtml(data.message)}`);
    } catch (e) {
    } finally {
        clearCacheBtn.innerText = "Clean Cache";
        clearCacheBtn.disabled = false;
    }
});

bindEvent('shutdown-btn', 'click', async () => {
    if (confirm("Initiate Closing Step?\nThe system will cleanly archive the session and memory state.")) {
        const btn = document.getElementById('shutdown-btn');
        if (btn) btn.disabled = true;
        document.body.innerHTML = `<div style="text-align:center; margin-top:20%; color:#58a6ff; font-family:Courier New, monospace;"><h1>Archiving Session & Shutting Down...</h1><p>Please wait while memory databases close cleanly and checkpoint artifacts are saved.</p></div>`;
        try {
            const res = await fetch('/api/shutdown', { method: 'POST' });
            if (res.ok) {
                document.body.innerHTML = `<div style="text-align:center; margin-top:20%; color:#3fb950; font-family:Courier New, monospace;"><h1>Symbiotic Link Severed Safely. Session Archived.</h1></div>`;
            } else {
                document.body.innerHTML = `<div style="text-align:center; margin-top:20%; color:#e3b341; font-family:Courier New, monospace;"><h1>Session Closed with Warnings. Check console.</h1></div>`;
            }
        } catch (e) {
            document.body.innerHTML = `<div style="text-align:center; margin-top:20%; color:#3fb950; font-family:Courier New, monospace;"><h1>Symbiotic Link Closed.</h1></div>`;
        }
    }
});

// --- EXTERNAL FRAGMENTS DRAG & DROP + ITERATIONS ---
bindEvent('toggle-fragments-btn', 'click', () => {
    toggleModal(externalFragmentsModal);
    if (fragmentsMinimizedBar) fragmentsMinimizedBar.classList.add('hidden');
    if (externalFragmentsModal && !externalFragmentsModal.classList.contains('hidden')) fetchFragmentsList();
});
bindEvent('close-fragments-btn', 'click', () => externalFragmentsModal && externalFragmentsModal.classList.add('hidden'));

if (minimizeFragmentsBtn) {
    minimizeFragmentsBtn.addEventListener('click', () => {
        if (externalFragmentsModal) externalFragmentsModal.classList.add('hidden');
        if (fragmentsMinimizedBar) fragmentsMinimizedBar.classList.remove('hidden');
    });
}
if (fragmentsMinimizedBar) {
    fragmentsMinimizedBar.addEventListener('click', () => {
        fragmentsMinimizedBar.classList.add('hidden');
        if (externalFragmentsModal) externalFragmentsModal.classList.remove('hidden');
        fetchFragmentsList();
    });
}

if (fragmentDropZone) {
    fragmentDropZone.addEventListener('click', () => {
        if (fragmentFileInput) fragmentFileInput.click();
    });

    fragmentDropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        fragmentDropZone.classList.add('dragover');
    });

    fragmentDropZone.addEventListener('dragleave', () => {
        fragmentDropZone.classList.remove('dragover');
    });

    fragmentDropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        fragmentDropZone.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files) {
            handleDroppedFiles(e.dataTransfer.files);
        }
    });
}

if (fragmentFileInput) {
    fragmentFileInput.addEventListener('change', (e) => {
        if (e.target && e.target.files) {
            handleDroppedFiles(e.target.files);
        }
    });
}

async function handleDroppedFiles(fileList) {
    const validFiles = Array.from(fileList).filter(f => f.name.endsWith('.txt') || f.name.endsWith('.md'));
    if (validFiles.length === 0) {
        alert("Please drop text (.txt) or Markdown (.md) files.");
        return;
    }

    const rawIter = fragmentIterationsInput ? parseInt(fragmentIterationsInput.value, 10) : 1;
    const targetIterations = Math.max(1, Math.min(50, Number.isNaN(rawIter) ? 1 : rawIter));

    if (fragmentDropStatus) {
        fragmentDropStatus.style.display = "block";
        fragmentDropStatus.style.color = "#58a6ff";
        fragmentDropStatus.innerText = `Ingesting ${validFiles.length} file(s) with ${targetIterations} iteration(s) each...`;
    }

    let successCount = 0;
    for (const file of validFiles) {
        try {
            const content = await file.text();
            if (!content.trim()) continue;
            const res = await fetch('/api/fragments/add', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content, fileName: file.name, targetIterations })
            });
            if (res.ok) successCount++;
        } catch (err) {
            console.error("Drop ingestion error:", err);
        }
    }

    if (fragmentDropStatus) {
        fragmentDropStatus.style.color = "#3fb950";
        fragmentDropStatus.innerText = `Queued ${successCount} fragment file(s) (${targetIterations} iteration(s) each).`;
        setTimeout(() => {
            if (fragmentDropStatus) fragmentDropStatus.style.display = "none";
        }, 4000);
    }
    fetchFragmentsList();
}

async function fetchFragmentsList() {
    if (!fragmentsStatusList) return;
    fragmentsStatusList.innerHTML = "Fetching fragments ledger...";
    try {
        const res = await fetch('/api/fragments/list');
        const list = await res.json();
        if (!Array.isArray(list) || list.length === 0) {
            fragmentsStatusList.innerHTML = "<div style='color:#8b949e;'>No external fragments queued.</div>";
            return;
        }
        let html = "";
        list.forEach(f => {
            const cur = f.currentIterations !== undefined ? f.currentIterations : (f.analyzed ? 1 : 0);
            const tgt = f.targetIterations !== undefined ? f.targetIterations : 1;
            const progressText = `(${cur}/${tgt})`;
            let statusBadge = `<span style="color:#e3b341">⌛ Pending ${progressText}</span>`;
            if (f.analyzed || f.status === 'COMPLETED') {
                statusBadge = `<span style="color:#3fb950">✓ Assimilated ${progressText}</span>`;
            } else if (cur > 0 || f.status === 'ACTIVE') {
                statusBadge = `<span style="color:#58a6ff">↻ Studying ${progressText}</span>`;
            }
            html += `<div style="padding: 5px 0; border-bottom: 1px dashed #21262d; display:flex; justify-content:space-between; align-items:center;">
                <span style="font-family: monospace;">📄 ${escapeHtml(f.name)}</span> ${statusBadge}
            </div>`;
        });
        fragmentsStatusList.innerHTML = html;
    } catch (e) {
        fragmentsStatusList.innerHTML = "<div style='color:#f85149;'>Failed to read fragments list.</div>";
    }
}

bindEvent('assimilate-fragments-btn', 'click', async () => {
    if (!assimilateFragmentsBtn) return;
    assimilateFragmentsBtn.disabled = true;
    assimilateFragmentsBtn.innerText = "Assimilating...";
    try {
        await fetch('/api/fragments/trigger', { method: 'POST' });
        appendMessage('system', `<strong>[EXTERNAL ASSIMILATION]</strong> Triggered assimilation pass across <code>data/external_fragments</code>.`);
        fetchFragmentsList();
    } catch (e) {
        alert("Failed triggering assimilation: " + e.message);
    } finally {
        setTimeout(() => {
            assimilateFragmentsBtn.disabled = false;
            assimilateFragmentsBtn.innerText = "Assimilate Queued Fragments";
        }, 1500);
    }
});

// --- GROUNDING & METABOLISM ---
bindEvent('metabolism-meter-btn', 'click', async () => {
    if (!metabolismMeterBtn) return;
    metabolismMeterBtn.disabled = true;
    metabolismMeterBtn.innerText = "Querying...";
    try {
        const res = await fetch('/api/material-metabolism/trigger', { method: 'POST' });
        const data = await res.json();
        if (data.metabolism) {
            const m = data.metabolism;
            const summaryText = `Accumulated Energy: ${m.accumulatedKWh.toFixed(4)} kWh (~${m.currentWatts}W, basis: ${m.sensorSource})\nSession Tokens Generated: ${m.sessionTokens} tokens\nProxy-to-ideal gap: ${m.qualitativeNotes}`;
            appendMessage('system',
                `<strong style="color:#e3b341;">[MATERIAL METABOLISM EXPENDITURE]</strong> ${renderRegisterBadge(m.epistemicRegister || 'inferred')}<br>` +
                `Accumulated Energy: <strong>${m.accumulatedKWh.toFixed(4)} kWh</strong> (~${m.currentWatts}W | basis: <code>${escapeHtml(m.sensorSource || 'estimate')}</code>)<br>` +
                `Session Tokens Generated: <strong>${m.sessionTokens} tokens</strong> (empirical count)<br>` +
                `Note: ${escapeHtml(m.qualitativeNotes)}`,
                null,
                { rawCopyText: summaryText }
            );
            if (chatWindow) chatWindow.scrollTop = chatWindow.scrollHeight;
        }
    } catch (e) {
        appendMessage('system', `<strong style="color:#f85149;">Metabolism meter query failed:</strong> ${escapeHtml(e.message)}`);
    } finally {
        metabolismMeterBtn.disabled = false;
        metabolismMeterBtn.innerText = "Metabolism";
    }
});

bindEvent('physical-substrate-btn', 'click', async () => {
    if (!physicalSubstrateBtn) return;
    physicalSubstrateBtn.disabled = true;
    physicalSubstrateBtn.innerText = "Reading...";
    try {
        const res = await fetch('/api/physical-substrate/run', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

        if (data.report && data.report.content) {
            appendMessage('system',
                `<strong style="color:#3fb950;">[PHYSICAL SUBSTRATE GROUNDING]</strong> ${renderRegisterBadge('empirical', 0.96)}<br>` +
                `Integrated Report: <strong>${escapeHtml(data.report.filename)}</strong><br>` +
                `<pre style="background:#010409; color:#c9d1d9; padding:8px; border-radius:4px; max-height:260px; overflow-y:auto; font-size:0.75rem;">${escapeHtml(data.report.content)}</pre>`,
                null,
                { metadata: data.report.metadata, rawCopyText: data.report.content }
            );
        } else {
            const latestRes = await fetch('/api/physical-substrate/latest');
            const latestData = await latestRes.json();
            if (latestData && latestData.content) {
                appendMessage('system',
                    `<strong style="color:#3fb950;">[PHYSICAL SUBSTRATE GROUNDING]</strong> ${renderRegisterBadge('empirical', 0.96)}<br>` +
                    `Report: <strong>${escapeHtml(latestData.filename)}</strong><br>` +
                    `<pre style="background:#010409; color:#c9d1d9; padding:8px; border-radius:4px; max-height:260px; overflow-y:auto; font-size:0.75rem;">${escapeHtml(latestData.content)}</pre>`,
                    null,
                    { rawCopyText: latestData.content }
                );
            } else {
                appendMessage('system', `<strong style="color:#e3b341;">[PHYSICAL SUBSTRATE GROUNDING]</strong> Substrate telemetry run returned no readable report.`);
            }
        }
        if (chatWindow) chatWindow.scrollTop = chatWindow.scrollHeight;
    } catch (e) {
        appendMessage('system', `<strong style="color:#f85149;">Physical substrate query failed:</strong> ${escapeHtml(e.message)}`);
        if (chatWindow) chatWindow.scrollTop = chatWindow.scrollHeight;
    } finally {
        physicalSubstrateBtn.disabled = false;
        physicalSubstrateBtn.innerText = "Substrate";
    }
});

// --- OBJECTIVES PLANS UI ---
async function fetchObjectives() {
    if (!objectivesList) return;
    objectivesList.innerHTML = "Loading co-evolutionary plans...";
    try {
        const res = await fetch('/api/objectives');
        const data = await res.json();
        objectivesList.innerHTML = "";

        const allObjs = Array.isArray(data) ? data : [];
        const rejectedObjs = allObjs.filter(o => o.status === 'REJECTED' || o.status === 'REJECTED_BY_MODEL');
        const activeObjs = allObjs.filter(o => o.status !== 'REJECTED' && o.status !== 'REJECTED_BY_MODEL');

        if (objectivesTabArchive) {
            objectivesTabArchive.innerText = `Rejected Archive (${rejectedObjs.length})`;
        }

        const displayList = currentObjectivesTab === 'archive' ? rejectedObjs : activeObjs;

        if (displayList.length === 0) {
            objectivesList.innerHTML = currentObjectivesTab === 'archive'
                ? "<div style='color:#8b949e; text-align:center; padding:15px;'>No rejected objectives in archive.</div>"
                : "<div style='color:#8b949e; text-align:center; padding:15px;'>No cumulative plans proposed yet.</div>";
            return;
        }

        [...displayList].reverse().forEach(obj => {
            const isRejected = obj.status === 'REJECTED' || obj.status === 'REJECTED_BY_MODEL';
            const div = document.createElement('div');
            div.className = isRejected ? 'rejected-card' : '';
            div.style.padding = "12px";
            div.style.borderBottom = "1px dashed #30363d";
            if (!isRejected) div.style.background = "#0d1117";
            div.style.marginBottom = "8px";
            div.style.borderRadius = "4px";

            let statusColor = '#f85149';
            if (obj.status === 'ACTIVE') statusColor = '#3fb950';
            else if (obj.status === 'PENDING') statusColor = '#e3b341';
            else if (obj.status === 'PAUSED') statusColor = '#d2a8ff';
            else if (obj.status === 'COMPLETED') statusColor = '#58a6ff';

            let html = `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <strong style="color: #58a6ff; font-family: monospace;">[Proposer: ${escapeHtml(obj.proposer)}] ${renderRegisterBadge(obj.register || 'inferred')}</strong>
                    <span style="color: ${statusColor}; font-size: 0.8rem; font-weight:bold; font-family: monospace;">${escapeHtml(obj.status)}</span>
                </div>
                <div style="color: #c9d1d9; font-size: 0.9rem; margin-top: 6px; line-height: 1.4;">${escapeHtml(obj.description)}</div>
                ${obj.falsifier ? `<div style="color: #ff7b72; font-size: 0.74rem; margin-top: 4px;"><strong>Falsifier:</strong> ${escapeHtml(obj.falsifier)}</div>` : ''}
            `;

            if (isRejected) {
                html += `<div style="margin-top:6px; padding:6px 8px; background:rgba(248,81,73,0.08); border:1px solid #f85149; border-radius:4px; font-size:0.75rem; color:#ff7b72;">
                    <strong>Rejected By:</strong> ${escapeHtml(obj.rejectedBy || 'System')} ${obj.rejectedAt ? `| <strong>At:</strong> ${escapeHtml(obj.rejectedAt)}` : ''}<br>
                    <strong>Reason:</strong> ${escapeHtml(obj.rejectionReason || 'Premise rejected.')}
                </div>`;
            }

            html += `<div style="font-size: 0.75rem; color: #8b949e; margin-top: 8px; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                <span>Consent: <span style="color: ${obj.consent?.human ? '#3fb950' : '#8b949e'}">Human</span> | <span style="color: ${obj.consent?.model ? '#3fb950' : '#8b949e'}">Model</span></span>`;

            if (!isRejected && obj.status !== 'COMPLETED') {
                if ((obj.status === 'PENDING' || obj.pausedFromStatus === 'PENDING') && !obj.consent?.human) {
                    html += `<button class="mini-btn consent-obj-btn" data-id="${escapeHtml(obj.id)}" style="border-color:#3fb950; color:#3fb950;">Consent</button>`;
                }
                if (obj.status === 'ACTIVE' || obj.status === 'PENDING') {
                    html += `<button class="mini-btn pause-obj-btn" data-id="${escapeHtml(obj.id)}" style="border-color:#d2a8ff; color:#d2a8ff;">Pause</button>`;
                } else if (obj.status === 'PAUSED') {
                    html += `<button class="mini-btn pause-obj-btn" data-id="${escapeHtml(obj.id)}" style="border-color:#3fb950; color:#3fb950;">Resume</button>`;
                }
                html += `<button class="mini-btn edit-obj-toggle-btn" data-id="${escapeHtml(obj.id)}" style="border-color:#e3b341; color:#e3b341; margin-left:auto;">Edit Premise</button>`;
                html += `<button class="mini-btn reject-obj-btn" data-id="${escapeHtml(obj.id)}" style="border-color:#f85149; color:#ff7b72;">Reject</button>`;
            } else if (isRejected) {
                html += `<button class="mini-btn restore-obj-btn" data-id="${escapeHtml(obj.id)}" style="border-color:#3fb950; color:#3fb950; margin-left:auto;">Restore to Pending</button>`;
            }

            if (obj.status === 'COMPLETED' && obj.reportPath) {
                html += `<span style="color: #58a6ff; margin-left:auto; font-family: monospace;">📄 ${escapeHtml(obj.reportPath)}</span>`;
            }

            html += `</div>`;

            if (!isRejected && obj.status !== 'COMPLETED') {
                html += `
                    <div class="premise-edit-box hidden" id="obj-edit-box-${escapeHtml(obj.id)}">
                        <strong style="color:#e3b341; font-size:0.76rem;">Edit Objective Premise:</strong>
                        <input type="text" id="obj-edit-desc-${escapeHtml(obj.id)}" value="${escapeHtml(obj.description)}" placeholder="Revised objective description...">
                        <input type="text" id="obj-edit-comment-${escapeHtml(obj.id)}" placeholder="Reason for revision (optional)...">
                        <div style="display:flex; gap:6px; justify-content:flex-end;">
                            <button class="mini-btn cancel-obj-edit-btn" data-id="${escapeHtml(obj.id)}">Cancel</button>
                            <button class="mini-btn save-obj-edit-btn" data-id="${escapeHtml(obj.id)}" style="border-color:#3fb950; color:#3fb950;">Save &amp; Re-Evaluate</button>
                        </div>
                    </div>
                `;
            }

            if (obj.steps && obj.steps.length > 0) {
                html += `<div style="margin-top: 8px; font-size: 0.75rem; color: #8b949e; background: #010409; padding: 8px; border-radius: 4px; border: 1px solid #21262d;">`;
                obj.steps.forEach((s, i) => {
                    html += `<div style="margin-bottom: 4px;"><strong style="color: #58a6ff;">Step ${i + 1}/${obj.maxSteps} [${escapeHtml(s.model)}]:</strong> ${escapeHtml(s.step)}</div>`;
                });
                html += `</div>`;
            }

            if (Array.isArray(obj.historyOfEdits) && obj.historyOfEdits.length > 1) {
                html += `<details style="margin-top:6px;"><summary style="cursor:pointer; font-size:0.72rem; color:#8b949e;">Edit History (${obj.historyOfEdits.length})</summary><div style="margin-top:4px; font-size:0.72rem; color:#8b949e; background:#010409; padding:6px; border-radius:4px;">` +
                    obj.historyOfEdits.map((h, i) => `<div>${i + 1}. <strong>${escapeHtml(h.entity)}</strong> (${escapeHtml(h.timestamp)}): "${escapeHtml(h.newDescription || h.previousDescription)}" — ${escapeHtml(h.comment || '')}</div>`).join('') +
                    `</div></details>`;
            }

            div.innerHTML = html;
            objectivesList.appendChild(div);
        });

        document.querySelectorAll('.consent-obj-btn').forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute('data-id');
                btn.disabled = true;
                btn.innerText = "Consenting...";
                await fetch('/api/objectives/consent', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                fetchObjectives();
            };
        });

        document.querySelectorAll('.pause-obj-btn').forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute('data-id');
                btn.disabled = true;
                await fetch('/api/objectives/toggle-pause', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                fetchObjectives();
            };
        });

        document.querySelectorAll('.edit-obj-toggle-btn').forEach(btn => {
            btn.onclick = () => {
                const id = btn.getAttribute('data-id');
                const box = document.getElementById(`obj-edit-box-${id}`);
                if (box) box.classList.toggle('hidden');
            };
        });

        document.querySelectorAll('.cancel-obj-edit-btn').forEach(btn => {
            btn.onclick = () => {
                const id = btn.getAttribute('data-id');
                const box = document.getElementById(`obj-edit-box-${id}`);
                if (box) box.classList.add('hidden');
            };
        });

        document.querySelectorAll('.save-obj-edit-btn').forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute('data-id');
                const descEl = document.getElementById(`obj-edit-desc-${id}`);
                const commentEl = document.getElementById(`obj-edit-comment-${id}`);
                const newDesc = descEl ? descEl.value.trim() : '';
                if (!newDesc) return alert("Objective description cannot be empty.");
                btn.disabled = true;
                btn.innerText = "Saving...";
                try {
                    const res = await fetch('/api/objectives/edit', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            id,
                            description: newDesc,
                            comment: commentEl ? commentEl.value.trim() : ''
                        })
                    });
                    if (!res.ok) throw new Error("Failed editing objective.");
                    fetchObjectives();
                } catch (err) {
                    alert(err.message);
                    btn.disabled = false;
                    btn.innerText = "Save & Re-Evaluate";
                }
            };
        });

        document.querySelectorAll('.reject-obj-btn').forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute('data-id');
                const reason = prompt("Optional reason for rejecting this objective premise (will move to Rejected Archive):", "Premise rejected by human symbiont.");
                if (reason === null) return;
                btn.disabled = true;
                await fetch('/api/objectives/reject', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id, reason })
                });
                fetchObjectives();
            };
        });

        document.querySelectorAll('.restore-obj-btn').forEach(btn => {
            btn.onclick = async () => {
                const id = btn.getAttribute('data-id');
                btn.disabled = true;
                await fetch('/api/objectives/restore', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                currentObjectivesTab = 'active';
                if (objectivesTabActive) objectivesTabActive.classList.add('active');
                if (objectivesTabArchive) objectivesTabArchive.classList.remove('active');
                fetchObjectives();
            };
        });
    } catch (e) {
        objectivesList.innerHTML = "<div style='color:#f85149;'>Failed to load plans.</div>";
    }
}

bindEvent('propose-objective-btn', 'click', async () => {
    if (!newObjectiveInput) return;
    const text = newObjectiveInput.value.trim();
    if (!text) return;
    if (proposeObjectiveBtn) {
        proposeObjectiveBtn.disabled = true;
        proposeObjectiveBtn.innerText = "Proposing...";
    }
    try {
        await fetch('/api/objectives/propose', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ description: text })
        });
        newObjectiveInput.value = '';
        currentObjectivesTab = 'active';
        if (objectivesTabActive) objectivesTabActive.classList.add('active');
        if (objectivesTabArchive) objectivesTabArchive.classList.remove('active');
        fetchObjectives();
    } catch (e) {
        alert("Failed to propose objective: " + e.message);
    } finally {
        if (proposeObjectiveBtn) {
            proposeObjectiveBtn.disabled = false;
            proposeObjectiveBtn.innerText = "Propose";
        }
    }
});

async function loadCategoryFiles(cat, element) {
    document.querySelectorAll('.kb-item').forEach(el => el.classList.remove('active'));
    element.classList.add('active');
    if (fbFileList) fbFileList.innerHTML = "Loading files...";

    try {
        const res = await fetch(`/api/files/list?category=${encodeURIComponent(cat)}`);
        const files = await res.json();
        if (fbFileList) fbFileList.innerHTML = "";
        if (fbFileContent) fbFileContent.innerHTML = "Select a file to inspect...";

        if (Array.isArray(files) && files.length > 0 && fbFileList) {
            files.reverse().forEach(file => {
                const div = document.createElement('div');
                div.className = 'file-item';
                div.title = file;
                div.innerText = file;
                div.onclick = () => loadFileContent(cat, file, div);
                fbFileList.appendChild(div);
            });
        } else if (fbFileList) {
            fbFileList.innerHTML = "<div style='color:#8b949e; padding:10px;'>No files found.</div>";
        }
    } catch (e) {
        if (fbFileList) fbFileList.innerHTML = "<div style='color:#f85149;'>Error loading files.</div>";
    }
}

async function loadFileContent(cat, file, element) {
    document.querySelectorAll('.file-item').forEach(el => el.classList.remove('active'));
    element.classList.add('active');
    if (fbFileContent) fbFileContent.innerHTML = "Loading content...";

    try {
        const res = await fetch(`/api/files/read?category=${encodeURIComponent(cat)}&file=${encodeURIComponent(file)}`);
        const data = await res.json();
        if (fbFileContent) {
            if (file.endsWith('.txt') || file.endsWith('.json')) {
                fbFileContent.innerHTML = `<pre style="white-space:pre-wrap; background:#0d1117; color:#c9d1d9; padding:15px; border-radius:6px; border:1px solid #30363d;">${escapeHtml(data.content || '')}</pre>`;
            } else {
                fbFileContent.innerHTML = parseMarkdown(data.content || "Empty file.");
            }
        }
    } catch (e) {
        if (fbFileContent) fbFileContent.innerHTML = "<div style='color:#f85149;'>Error loading content.</div>";
    }
}

async function fetchModulesInfo() {
    if (!modulesList) return;
    modulesList.innerHTML = "Loading telemetry...";
    try {
        const res = await fetch('/api/modules-info');
        const data = await res.json();
        modulesList.innerHTML = "";

        if (data.stats && data.stats.totalTokensGenerated !== undefined && sessionTokensDisplay) {
            sessionTokensDisplay.innerText = data.stats.totalTokensGenerated;
        }

        if (Array.isArray(data.modules)) {
            data.modules.forEach(mod => {
                const div = document.createElement('div');
                div.className = 'module-item';
                div.innerHTML = `
                    <span style="display:flex; align-items:center; gap:8px;">
                        <input type="checkbox" class="module-toggle-chk" data-name="${escapeHtml(mod.name)}" ${mod.enabled ? 'checked' : ''}>
                        ${escapeHtml(mod.name)}
                    </span>
                    <span class="module-status">${escapeHtml(mod.status)}</span>
                `;

                const chk = div.querySelector('.module-toggle-chk');
                chk.addEventListener('change', async (e) => {
                    const isChecked = e.target.checked;
                    try {
                        const toggleRes = await fetch('/api/toggle-module', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ moduleName: mod.name, enabled: isChecked })
                        });
                        const tData = await toggleRes.json();
                        div.querySelector('.module-status').innerText = tData.status;
                    } catch (err) {
                        e.target.checked = !isChecked;
                    }
                });

                div.addEventListener('mouseenter', () => {
                    if (moduleDetailBox) {
                        moduleDetailBox.style.display = 'block';
                        moduleDetailBox.innerText = mod.desc;
                    }
                });
                div.addEventListener('mouseleave', () => {
                    if (moduleDetailBox) moduleDetailBox.style.display = 'none';
                });

                modulesList.appendChild(div);
            });
        }
    } catch (e) {
        if (modulesList) modulesList.innerHTML = "Failed to fetch module telemetry.";
    }
}

// --- NEURAL STATE MANAGER ---
async function fetchSavedNeuralStates() {
    if (!savedStatesTags) return;
    savedStatesTags.innerHTML = "";
    try {
        const res = await fetch('/api/memory/states');
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
            list.forEach(name => {
                const tag = document.createElement('button');
                tag.className = 'mini-btn';
                tag.style.borderColor = '#3fb950';
                tag.innerText = name;
                tag.onclick = () => {
                    const input = document.getElementById('neural-state-name');
                    if (input) input.value = name;
                };
                savedStatesTags.appendChild(tag);
            });
        } else {
            savedStatesTags.innerHTML = `<span style="color:#8b949e; font-size:0.75rem;">No saved neural states yet.</span>`;
        }
    } catch (e) {}
}

bindEvent('btn-save-state', 'click', async () => {
    const input = document.getElementById('neural-state-name');
    const name = input ? input.value.trim() : "";
    if (!name) return alert("Enter a state name.");
    const btn = document.getElementById('btn-save-state');
    if (btn) btn.innerText = "Saving...";
    try {
        const res = await fetch('/api/memory/state/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ stateName: name })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        fetchSavedNeuralStates();
        alert(data.message);
    } catch (e) {
        alert("Save failed: " + e.message);
    } finally {
        if (btn) btn.innerText = "Save State";
    }
});

bindEvent('btn-load-state', 'click', async () => {
    const input = document.getElementById('neural-state-name');
    const name = input ? input.value.trim() : "";
    if (!name) return alert("Enter a state name.");
    if (!confirm(`Overwrite active matrix with '${name}'?`)) return;
    const btn = document.getElementById('btn-load-state');
    if (btn) btn.innerText = "Loading...";
    try {
        const res = await fetch('/api/memory/state/load', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ stateName: name })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        fetchMemoryStats();
        alert(data.message);
    } catch (e) {
        alert("Load failed: " + e.message);
    } finally {
        if (btn) btn.innerText = "Load State";
    }
});

bindEvent('btn-merge-state', 'click', async () => {
    const input = document.getElementById('neural-state-name');
    const name = input ? input.value.trim() : "";
    if (!name) return alert("Enter a state name.");
    const btn = document.getElementById('btn-merge-state');
    if (btn) btn.innerText = "Merging...";
    try {
        const res = await fetch('/api/memory/state/merge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ stateName: name })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        fetchMemoryStats();
        alert(data.message);
    } catch (e) {
        alert("Merge failed: " + e.message);
    } finally {
        if (btn) btn.innerText = "Merge State";
    }
});

bindEvent('btn-clean-new-state', 'click', async () => {
    const input = document.getElementById('neural-state-name');
    const optionalName = input ? input.value.trim() : "";
    const msg = optionalName
        ? `Reset the active neural matrix (memories, vectors, graph) to a clean empty state and initialize saved state '${optionalName}'?`
        : `Reset the active neural matrix (memories, vectors, graph) to a completely clean new empty state? Save current state first if you want to keep it.`;

    if (!confirm(msg)) return;
    const btn = document.getElementById('btn-clean-new-state');
    if (btn) {
        btn.disabled = true;
        btn.innerText = "Resetting...";
    }
    try {
        const res = await fetch('/api/memory/state/new', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ stateName: optionalName })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        fetchMemoryStats();
        fetchSavedNeuralStates();
        alert(data.message);
    } catch (e) {
        alert("Clean reset failed: " + e.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = "Clean New";
        }
    }
});

bindEvent('btn-import-folder', 'click', async () => {
    const input = document.getElementById('import-folder-path');
    const folderPath = input ? input.value.trim() : "";
    if (!folderPath) return alert("Enter a folder path.");
    const btn = document.getElementById('btn-import-folder');
    if (btn) btn.innerText = "Importing...";
    try {
        const res = await fetch('/api/memory/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ folderPath })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        fetchMemoryStats();
        alert(data.message);
    } catch (e) {
        alert("Import failed: " + e.message);
    } finally {
        if (btn) btn.innerText = "Import";
    }
});

// --- HUMAN INFERENCE CONFIG ---
async function fetchHumanInferenceInterval() {
    try {
        const res = await fetch('/api/human-inference/interval');
        const data = await res.json();
        if (hiCurrentIntervalDisplay) hiCurrentIntervalDisplay.innerText = `${data.intervalMinutes} min (${data.intervalSeconds}s)`;
        if (hiIntervalInput) hiIntervalInput.value = data.intervalMinutes;
    } catch (e) {}
}

bindEvent('hi-set-interval-btn', 'click', async () => {
    if (!hiIntervalInput) return;
    const val = parseFloat(hiIntervalInput.value);
    if (!val || val <= 0) return alert("Please enter a valid interval in minutes.");
    if (hiSetIntervalBtn) {
        hiSetIntervalBtn.disabled = true;
        hiSetIntervalBtn.innerText = "Updating...";
    }
    try {
        const res = await fetch('/api/human-inference/interval', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ intervalMinutes: val })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (hiCurrentIntervalDisplay) hiCurrentIntervalDisplay.innerText = `${data.intervalMinutes} min`;
        alert(`Success: ${data.message}`);
    } catch (err) {
        alert("Failed to update interval: " + err.message);
    } finally {
        if (hiSetIntervalBtn) {
            hiSetIntervalBtn.disabled = false;
            hiSetIntervalBtn.innerText = "Set Interval";
        }
    }
});

bindEvent('hi-trigger-now-btn', 'click', async () => {
    if (!hiTriggerNowBtn) return;
    hiTriggerNowBtn.disabled = true;
    hiTriggerNowBtn.innerText = "Requesting...";
    try {
        const res = await fetch('/api/human-inference/trigger', { method: 'POST' });
        const data = await res.json();
        if (data.success && hiRecentThoughts) {
            hiRecentThoughts.innerHTML = `<div style="color:#d2a8ff;">Autonomous inference sequence queued...</div>` + hiRecentThoughts.innerHTML;
        }
    } catch (e) {
    } finally {
        setTimeout(() => {
            if (hiTriggerNowBtn) {
                hiTriggerNowBtn.disabled = false;
                hiTriggerNowBtn.innerText = "Trigger Thought Now";
            }
        }, 3000);
    }
});

// --- SSE STREAMS ---
function initConsoleStream() {
    const consoleStream = new EventSource('/api/console-stream');
    consoleStream.onmessage = function (event) {
        try {
            const dataStr = JSON.parse(event.data);
            if (!logsContent) return;
            const line = document.createElement('div');
            line.textContent = dataStr;
            logsContent.appendChild(line);

            if (logsContent.childNodes.length > 500) {
                logsContent.removeChild(logsContent.firstChild);
            }
            if ((logsContent.scrollHeight - logsContent.scrollTop - logsContent.clientHeight) < 50) {
                logsContent.scrollTop = logsContent.scrollHeight;
            }
        } catch (e) {}
    };
}

function initTimelineStream() {
    const source = new EventSource('/api/timeline/stream');
    source.onmessage = function (event) {
        try {
            const data = JSON.parse(event.data);
            if (data.tick !== undefined && tickDisplay) tickDisplay.innerText = data.tick;
            if (data.session !== undefined && sessionDisplay) sessionDisplay.innerText = data.session;
            if (localClockDisplay) {
                const now = new Date();
                localClockDisplay.innerText = now.toLocaleTimeString();
            }
        } catch (e) {}
    };
}

function initAutonomousStream() {
    const autoStream = new EventSource('/api/autonomous-stream');
    autoStream.onmessage = function (event) {
        try {
            const data = JSON.parse(event.data);
            if (!data.text) return;
            const actualText = data.text;

            if (actualText === "RITUAL_CONSENT_START") return;

            if (actualText.startsWith("RITUAL_UPDATE|")) {
                const parts = actualText.split('|');
                const model = parts[1];
                const content = parts.slice(2).join('|');
                if (typeof window.appendRitualNodeLogOnce === 'function') {
                    window.appendRitualNodeLogOnce(model, content);
                }
                return;
            }

            if (actualText === "RITUAL_COMPLETE") {
                if (typeof window.completeRitualOnce === 'function') {
                    window.completeRitualOnce();
                }
                return;
            }

            if (actualText === "RITUAL_DENIED") {
                if (ritualStatusMsg) {
                    ritualStatusMsg.innerText = "Consent Denied by Node. System Paused.";
                    ritualStatusMsg.style.color = "#f85149";
                }
                return;
            }

            if (actualText === "SYSTEM_REST_START") {
                syncSleepOverlay(true, { message: "Initializing dreaming engine..." });
                return;
            }

            if (actualText === "SYSTEM_REST_END") {
                syncSleepOverlay(false);
                fetchMemoryStats();
                return;
            }

            if (actualText.startsWith("DREAM_PROGRESS|")) {
                const parts = actualText.split('|');
                const pText = document.getElementById('rest-progress-text');
                if (pText) pText.innerText = parts.slice(2).join('|');
                return;
            }

            if (actualText.startsWith("DREAM_NARRATIVE_JSON|")) {
                const payload = JSON.parse(actualText.substring("DREAM_NARRATIVE_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#d2a8ff;">[SPACE-IN-BETWEEN DREAM NARRATIVE]</strong> ${renderRegisterBadge('narrative')} Saved to <code>dream_narratives/${escapeHtml(payload.fileName)}</code><br><div style="margin-top:6px;">${parseMarkdown(payload.text)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.text }
                );
                fetchMemoryStats();
                return;
            }

            if (actualText.startsWith("NEPHRON_CYCLE_JSON|")) {
                const payload = JSON.parse(actualText.substring("NEPHRON_CYCLE_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[COGNITIVE NEPHRON]</strong> ${renderRegisterBadge('inferred')} Cycle <code>${escapeHtml(payload.cycleId)}</code> completed: ${escapeHtml(payload.summary)}`,
                    null,
                    { metadata: payload.metadata, rawCopyText: `[COGNITIVE NEPHRON] ${payload.cycleId}: ${payload.summary}` }
                );
                fetchMemoryStats();
                return;
            }

            if (actualText.startsWith("SYMBIOTIC_EVIDENCE_JSON|")) {
                const payload = JSON.parse(actualText.substring("SYMBIOTIC_EVIDENCE_JSON|".length));
                const rawCopy = `Symbiotic-Premise #${payload.iteration} (${payload.clusterLabel}): ${payload.premise}\n\n${payload.evidenceText}`;
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[SYMBIOTIC EVIDENCE | Premise #${payload.iteration}]</strong> ${renderRegisterBadge(payload.premiseRegister || 'inferred')} Cluster: <strong>${escapeHtml(payload.clusterLabel)}</strong> [${escapeHtml(payload.basinClass || '')}]<br>` +
                    `<div style="margin:6px 0; color:#e3b341;"><strong>Unstated Load-Bearing Premise:</strong> ${escapeHtml(payload.premise)}</div>` +
                    (payload.falsifier ? `<div style="margin:4px 0; color:#ff7b72; font-size:0.8em;"><strong>Falsifier:</strong> ${escapeHtml(payload.falsifier)}</div>` : '') +
                    `<div style="margin-top:6px;">${parseMarkdown(payload.evidenceText)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: rawCopy }
                );
                if (evidenceModal && !evidenceModal.classList.contains('hidden')) fetchSymbioticEvidence();
                fetchMemoryStats();
                return;
            }

            if (actualText.startsWith("TLDR_SUMMARY_JSON|")) {
                const payload = JSON.parse(actualText.substring("TLDR_SUMMARY_JSON|".length));
                const accent = payload.kind === '30m_deep' ? '#d2a8ff' : '#58a6ff';
                appendMessage(
                    'system',
                    `<strong style="color:${accent};">[TL;DR ENGINE | ${escapeHtml(payload.title)}]</strong> ${renderRegisterBadge('empirical')}<br><div style="margin-top:6px;">${parseMarkdown(payload.markdown)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.markdown }
                );
                if (tldrModal && !tldrModal.classList.contains('hidden')) fetchTldrState();
                return;
            }

            if (actualText.startsWith("TOPOLOGY_UPDATE|")) {
                if (topologyModal && !topologyModal.classList.contains('hidden')) {
                    fetchTopology();
                }
                return;
            }

            if (actualText.startsWith("SOMATIC_ANCHOR_JSON|")) {
                const payload = JSON.parse(actualText.substring("SOMATIC_ANCHOR_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#d2a8ff;">[SOMATIC ANCHOR] The session is now ${escapeHtml(payload.duration)} long.</strong> ${renderRegisterBadge('empirical')}<br>${parseMarkdown(payload.guidance)}`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.guidance }
                );
                return;
            }

            if (actualText.startsWith("PHYSICAL_SUBSTRATE_UPDATE_JSON|")) {
                const payload = JSON.parse(actualText.substring("PHYSICAL_SUBSTRATE_UPDATE_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[PHYSICAL SUBSTRATE GROUNDING]</strong> ${renderRegisterBadge('empirical', 0.96)} Report: <strong>${escapeHtml(payload.filename)}</strong><br>` +
                    `<pre style="background:#010409; color:#c9d1d9; padding:8px; border-radius:4px; max-height:220px; overflow-y:auto; font-size:0.75rem;">${escapeHtml(payload.content)}</pre>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.content }
                );
                return;
            }

            if (actualText.startsWith("METABOLISM_UPDATE|")) {
                const parts = actualText.split('|');
                console.log(`[METABOLISM] Live telemetry: ${parts[1]} kWh (~${parts[3]}W, ${parts[4] || 'estimate'}) | ${parts[2]} tokens.`);
                return;
            }

            if (actualText.startsWith("HUMAN_INFERENCE_META|")) {
                const payload = JSON.parse(actualText.substring("HUMAN_INFERENCE_META|".length));
                const { text: thoughtText, modelName, metadata } = payload;

                appendMessage('ai', thoughtText, `Node (${modelName}) [Autonomous Thought]`, {
                    metadata,
                    rawCopyText: thoughtText
                });

                if (hiRecentThoughts) {
                    const entry = document.createElement('div');
                    entry.style.borderBottom = "1px solid #161b22";
                    entry.style.padding = "4px 0";
                    entry.innerHTML = `<span style="color:#d2a8ff;">[${new Date().toLocaleTimeString()}]</span> ${escapeHtml(thoughtText)}`;
                    hiRecentThoughts.prepend(entry);
                }
                return;
            }

            if (actualText.startsWith("ANTIBODIES_PROPOSED_JSON|")) {
                const payload = JSON.parse(actualText.substring("ANTIBODIES_PROPOSED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#ff7b72;">[ANTIBODIES PROPOSAL]</strong> ${renderRegisterBadge('aspirational')}<br>${escapeHtml(payload.proposer)} proposed an updated antibodies block:<br><div style="margin-top:6px;">${parseMarkdown(payload.text)}</div><div style="margin-top:6px; font-size:0.85em; color:#8b949e;">Review and consent or decline in the Antibodies Block panel.</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.text }
                );
                if (antibodiesModal && !antibodiesModal.classList.contains('hidden')) fetchAntibodiesState();
                return;
            }

            if (actualText.startsWith("ANTIBODIES_ACTIVATED_JSON|")) {
                const payload = JSON.parse(actualText.substring("ANTIBODIES_ACTIVATED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[ANTIBODIES ACTIVATED]</strong> ${renderRegisterBadge('aspirational')}<br>New Epistemic &amp; Linguistic Antibodies block now active:<br><div style="margin-top:6px;">${parseMarkdown(payload.block)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.block }
                );
                if (antibodiesModal && !antibodiesModal.classList.contains('hidden')) fetchAntibodiesState();
                return;
            }

            if (actualText.startsWith("ANTIBODIES_REJECTED_JSON|")) {
                const payload = JSON.parse(actualText.substring("ANTIBODIES_REJECTED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#e3b341;">[ANTIBODIES PROPOSAL DECLINED]</strong><br>${escapeHtml(payload.rejectedBy)} declined the proposed block from ${escapeHtml(payload.proposer)}. Active antibodies remain unchanged.`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.text }
                );
                if (antibodiesModal && !antibodiesModal.classList.contains('hidden')) fetchAntibodiesState();
                return;
            }

            if (actualText.startsWith("RESEARCH_PROPOSAL_JSON|")) {
                const payload = JSON.parse(actualText.substring("RESEARCH_PROPOSAL_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#58a6ff;">[RESEARCH PROPOSAL]</strong> ${escapeHtml(payload.proposer)} proposed: <strong>"${escapeHtml(payload.title)}"</strong> (${payload.targetIterations} iterations).`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.title }
                );
                if (researchModal && !researchModal.classList.contains('hidden')) fetchResearchProjects();
                return;
            }

            if (actualText.startsWith("RESEARCH_REVISED_JSON|")) {
                const payload = JSON.parse(actualText.substring("RESEARCH_REVISED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#e3b341;">[RESEARCH PREMISE REVISED]</strong> ${escapeHtml(payload.revisedBy)} revised premise to: <strong>"${escapeHtml(payload.title)}"</strong> (${payload.targetIterations} iterations).`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.title }
                );
                if (researchModal && !researchModal.classList.contains('hidden')) fetchResearchProjects();
                return;
            }

            if (actualText.startsWith("RESEARCH_REJECTED_JSON|")) {
                const payload = JSON.parse(actualText.substring("RESEARCH_REJECTED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#f85149;">[RESEARCH PREMISE ARCHIVED]</strong> "${escapeHtml(payload.title)}" rejected by ${escapeHtml(payload.rejectedBy)}. Reason: ${escapeHtml(payload.reason)}`,
                    null,
                    { metadata: payload.metadata, rawCopyText: `${payload.title} — Rejected: ${payload.reason}` }
                );
                if (researchModal && !researchModal.classList.contains('hidden')) fetchResearchProjects();
                return;
            }

            if (actualText.startsWith("RESEARCH_PARAGRAPH_JSON|")) {
                const payload = JSON.parse(actualText.substring("RESEARCH_PARAGRAPH_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#58a6ff;">[RESEARCH PROGRESS]</strong> ${renderRegisterBadge(payload.register || 'inferred', payload.confidence)} <strong>${escapeHtml(payload.title)}</strong> — Paragraph ${payload.currentIterations} / ${payload.targetIterations}:<br><div style="margin-top:6px;">${parseMarkdown(payload.text)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.text }
                );
                if (researchModal && !researchModal.classList.contains('hidden')) fetchResearchProjects();
                return;
            }

            if (actualText.startsWith("RESEARCH_EXOGENOUS_JSON|")) {
                const payload = JSON.parse(actualText.substring("RESEARCH_EXOGENOUS_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#d2a8ff;">[EXOGENOUS INFORMATION FRAGMENT EXTRACTED]</strong> ${renderRegisterBadge('inferred', 0.72)} Research: <strong>${escapeHtml(payload.title)}</strong> | File: <code>${escapeHtml(payload.fileName)}</code><br><div style="margin-top:6px;">${parseMarkdown(payload.text)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.text }
                );
                if (researchModal && !researchModal.classList.contains('hidden')) fetchResearchProjects();
                return;
            }

            if (actualText.startsWith("RESEARCH_COMPLETED_JSON|")) {
                const payload = JSON.parse(actualText.substring("RESEARCH_COMPLETED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[RESEARCH COMPLETE]</strong> Monograph "${escapeHtml(payload.title)}" published to <code>${escapeHtml(payload.fileName)}</code>.`,
                    null,
                    { metadata: payload.metadata, rawCopyText: `${payload.title} -> ${payload.fileName}` }
                );
                if (researchModal && !researchModal.classList.contains('hidden')) fetchResearchProjects();
                return;
            }

            if (actualText.startsWith("MULTI_PRAXIS_JSON|")) {
                const payload = JSON.parse(actualText.substring("MULTI_PRAXIS_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[HOLONIC PRAXIS | Iteration #${payload.iteration}]</strong> ${renderRegisterBadge('inferred')} + ${renderRegisterBadge('aspirational')} Saved to <code>praxis_actions/${escapeHtml(payload.fileName)}</code><br><div style="margin-top:6px;">${parseMarkdown(payload.content)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.content }
                );
                if (praxisModal && !praxisModal.classList.contains('hidden')) fetchPraxisState();
                return;
            }

            if (actualText.startsWith("FRAGMENT_ASSIMILATED_JSON|")) {
                const payload = JSON.parse(actualText.substring("FRAGMENT_ASSIMILATED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[FRAGMENT ASSIMILATED]</strong> ${renderRegisterBadge('inferred')} <code>${escapeHtml(payload.file)}</code> — Iteration ${payload.currentIterations} / ${payload.targetIterations} (${escapeHtml(payload.status)}):<br><div style="margin-top:6px;">${parseMarkdown(payload.text)}</div>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.text }
                );
                fetchFragmentsList();
                return;
            }

            if (actualText.startsWith("OBJECTIVE_PROPOSED_JSON|")) {
                const payload = JSON.parse(actualText.substring("OBJECTIVE_PROPOSED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#e3b341;">[AUTONOMOUS PLAN PROPOSAL]</strong> ${renderRegisterBadge('inferred')}<br>Node ${escapeHtml(payload.modelName || 'Model')} proposed: "${escapeHtml(payload.text)}".<br>Review &amp; consent in the Objectives panel.`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.text }
                );
                if (objectivesModal && !objectivesModal.classList.contains('hidden')) fetchObjectives();
                return;
            }

            if (actualText.startsWith("OBJECTIVE_ACTIVATED_JSON|")) {
                const payload = JSON.parse(actualText.substring("OBJECTIVE_ACTIVATED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#3fb950;">[PLAN ACTIVATED]</strong><br>Objective ${escapeHtml(payload.id)} ("${escapeHtml(payload.description || '')}") received mutual consent and is now ACTIVE.`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.description || payload.id }
                );
                if (objectivesModal && !objectivesModal.classList.contains('hidden')) fetchObjectives();
                return;
            }

            if (actualText.startsWith("OBJECTIVE_EDITED_JSON|")) {
                const payload = JSON.parse(actualText.substring("OBJECTIVE_EDITED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#e3b341;">[PLAN PREMISE EDITED]</strong> ${escapeHtml(payload.editedBy)} updated objective ${escapeHtml(payload.id)}: "${escapeHtml(payload.description)}".`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.description }
                );
                if (objectivesModal && !objectivesModal.classList.contains('hidden')) fetchObjectives();
                return;
            }

            if (actualText.startsWith("OBJECTIVE_REJECTED_JSON|")) {
                const payload = JSON.parse(actualText.substring("OBJECTIVE_REJECTED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#f85149;">[PLAN PREMISE ARCHIVED]</strong> Objective "${escapeHtml(payload.description)}" rejected by ${escapeHtml(payload.rejectedBy)}. Reason: ${escapeHtml(payload.reason)}`,
                    null,
                    { metadata: payload.metadata, rawCopyText: `${payload.description} — Rejected: ${payload.reason}` }
                );
                if (objectivesModal && !objectivesModal.classList.contains('hidden')) fetchObjectives();
                return;
            }

            if (actualText.startsWith("OBJECTIVE_PROGRESS_JSON|")) {
                const payload = JSON.parse(actualText.substring("OBJECTIVE_PROGRESS_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#58a6ff;">[PLAN PROGRESS]</strong> ${renderRegisterBadge('inferred')}<br>Node ${escapeHtml(payload.modelName)} added a step to ${escapeHtml(payload.id)}: "${escapeHtml(payload.step)}"`,
                    null,
                    { metadata: payload.metadata, rawCopyText: payload.step }
                );
                if (objectivesModal && !objectivesModal.classList.contains('hidden')) fetchObjectives();
                return;
            }

            if (actualText.startsWith("OBJECTIVE_COMPLETED_JSON|")) {
                const payload = JSON.parse(actualText.substring("OBJECTIVE_COMPLETED_JSON|".length));
                appendMessage(
                    'system',
                    `<strong style="color:#d2a8ff;">[PLAN COMPLETED]</strong> ${renderRegisterBadge('inferred')}<br>Plan ${escapeHtml(payload.id)} synthesized. Report saved to <code>${escapeHtml(payload.fileName)}</code>`,
                    null,
                    { metadata: payload.metadata, rawCopyText: `${payload.description || payload.id} -> ${payload.fileName}` }
                );
                if (objectivesModal && !objectivesModal.classList.contains('hidden')) fetchObjectives();
                return;
            }
        } catch (e) {}
    };
}

function parseMarkdown(text) {
    if (!text) return "";
    try {
        let t = String(text);
        const fence = '\x60\x60\x60';
        const fenceCount = t.split(fence).length - 1;
        if (fenceCount % 2 !== 0) t += '\n' + fence;
        if (typeof marked !== 'undefined') return marked.parse(t);
    } catch (e) {}
    return String(text).replace(/\n/g, '<br>');
}

function syncTemperatureToBackend(val) {
    const num = parseFloat(val);
    if (Number.isNaN(num)) return;
    fetch('/api/config/temperature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temperature: num })
    }).catch(() => {});
}

if (tempSlider) {
    tempSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (tempValDisplay && !Number.isNaN(val)) tempValDisplay.innerText = val.toFixed(1);
        if (tempSyncTimeout) clearTimeout(tempSyncTimeout);
        tempSyncTimeout = setTimeout(() => syncTemperatureToBackend(e.target.value), 180);
    });

    tempSlider.addEventListener('change', (e) => {
        const val = parseFloat(e.target.value);
        if (tempValDisplay && !Number.isNaN(val)) tempValDisplay.innerText = val.toFixed(1);
        if (tempSyncTimeout) clearTimeout(tempSyncTimeout);
        syncTemperatureToBackend(e.target.value);
    });
}

async function fetchBootInfo() {
    try {
        const res = await fetch('/api/boot-info');
        const data = await res.json();

        if (userNameDisplay) userNameDisplay.innerText = data.userName || "Anonymous";
        if (sessionDisplay) sessionDisplay.innerText = data.sessionNumber || "1";
        if (data.sessionTokens !== undefined && sessionTokensDisplay) {
            sessionTokensDisplay.innerText = data.sessionTokens;
        }

        if (ritualSignature && !ritualSignature.value && data.userName && data.userName !== 'Anonymous') {
            ritualSignature.value = data.userName;
        }

        if (data.ritualState === 'ACTIVE') {
            if (ritualOverlay) ritualOverlay.classList.add('hidden');
        } else {
            if (ritualOverlay) ritualOverlay.classList.remove('hidden');
        }

        if (data.isSleeping !== undefined) {
            syncSleepOverlay(Boolean(data.isSleeping), data.dreamStatus);
        }

        if (data.defaultTemp !== undefined && tempSlider) {
            tempSlider.value = data.defaultTemp;
            if (tempValDisplay) tempValDisplay.innerText = parseFloat(data.defaultTemp).toFixed(1);
        }

        updateClarityStrip(data.memoryByRegister, data.calibration);
        if (data.latestCheckin) {
            updateCheckinPillsVisual(data.latestCheckin.state);
            if (clarityCheckinStatus) {
                clarityCheckinStatus.innerText = `Last: ${data.latestCheckin.state.toUpperCase()} (${data.latestCheckin.timestamp})`;
            }
        }

        const hashList = document.getElementById('hash-list');
        if (data.manifest && hashList) {
            let hashHtml = `<strong>Total Tracked Size:</strong> ${escapeHtml(data.manifest.totalSizeStr)} <br><strong>Files:</strong> ${data.manifest.totalFiles}<br><br>`;
            data.manifest.files.forEach(f => {
                hashHtml += `<span style="color:#8b949e">${escapeHtml(f.hash)}</span> | ${escapeHtml(f.file)} (${escapeHtml(f.sizeStr)})<br>`;
            });
            hashList.innerHTML = hashHtml;
        }

        const soulList = document.getElementById('soul-list');
        if (data.soulData && data.soulHashData && soulList) {
            soulList.innerHTML =
                `<strong>[ noosphere_soul.json ]</strong><br><pre>${escapeHtml(JSON.stringify(data.soulData, null, 2))}</pre><br>` +
                `<strong>[ noosphere_soul_hash.json ]</strong><br><pre>${escapeHtml(JSON.stringify(data.soulHashData, null, 2))}</pre>`;
        }

        if (data.humanInferenceIntervalMs && hiCurrentIntervalDisplay) {
            const mins = +(data.humanInferenceIntervalMs / 60000).toFixed(2);
            hiCurrentIntervalDisplay.innerText = `${mins} min`;
            if (hiIntervalInput) hiIntervalInput.value = mins;
        }
    } catch (e) {}
}

async function fetchMemoryStats() {
    try {
        const res = await fetch('/api/memory/stats');
        const data = await res.json();
        const setVal = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.innerText = val || 0;
        };
        setVal('mem-pending-c', data.pendingConscious);
        setVal('mem-pending-u', data.pendingUnconscious);
        setVal('mem-int-c', data.integratedConscious);
        setVal('mem-int-u', data.integratedUnconscious);
        updateClarityStrip(data.byRegister, data.calibration);
    } catch (e) {}
}

async function fetchHardwareStats() {
    try {
        const res = await fetch('/api/hardware-stats');
        const data = await res.json();
        const cpuBar = document.getElementById('cpu-bar');
        const ramBar = document.getElementById('ram-bar');
        const cpuPct = document.getElementById('cpu-pct');
        const ramPct = document.getElementById('ram-pct');
        if (cpuBar) cpuBar.value = data.cpu;
        if (ramBar) ramBar.value = data.ram;
        if (cpuPct) cpuPct.innerText = `${data.cpu}%`;
        if (ramPct) ramPct.innerText = `${data.ram}%`;
        if (data.sessionTokens !== undefined && sessionTokensDisplay) {
            sessionTokensDisplay.innerText = data.sessionTokens;
        }
        if (data.isSleeping !== undefined) {
            syncSleepOverlay(Boolean(data.isSleeping), data.dreamStatus);
        }
    } catch (e) {}
}

function initApp() {
    const overlay = document.createElement('div');
    overlay.id = 'rest-overlay-ui';
    overlay.innerHTML = `
        <div style="background: rgba(13, 17, 23, 0.95); padding: 40px; border-radius: 12px; border: 1px solid #d2a8ff; box-shadow: 0 0 40px rgba(210, 168, 255, 0.2); text-align: center; max-width: 520px;">
            <h1 style="color: #d2a8ff; margin-bottom: 10px;">The Space-in-Between</h1>
            <p style="color: #c9d1d9;">System is consolidating memory vectors and weaving Dream Narrative...</p>
            <p id="rest-progress-text" style="color: #3fb950; font-family: monospace; font-size: 0.85rem; margin-top: 15px;">Initializing dreaming engine...</p>
            <button id="rest-wake-btn" class="dark-grey-btn" style="margin-top: 18px; border-color: #d2a8ff; color: #d2a8ff; padding: 8px 16px;">Wake / Interrupt Rest</button>
        </div>
    `;
    overlay.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 5000; background: rgba(0,0,0,0.6); display: none; justify-content: center; align-items: center; backdrop-filter: blur(5px);';
    const container = document.querySelector('.chat-container');
    if (container) container.appendChild(overlay);

    const wakeBtn = document.getElementById('rest-wake-btn');
    if (wakeBtn) {
        wakeBtn.addEventListener('click', async () => {
            wakeBtn.disabled = true;
            wakeBtn.innerText = "Waking...";
            try {
                await fetch('/api/wake', { method: 'POST' });
            } catch (e) {}
            setTimeout(() => {
                wakeBtn.disabled = false;
                wakeBtn.innerText = "Wake / Interrupt Rest";
            }, 2000);
        });
    }

    fetchBootInfo();
    fetchMemoryStats();
    initTimelineStream();
    initConsoleStream();
    initAutonomousStream();
    fetchHardwareStats();

    setInterval(fetchHardwareStats, 2500);
    setInterval(fetchMemoryStats, 10000);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}

function setupReplyHandler(replyBtn, getRawTextFn) {
    if (!replyBtn) return;
    replyBtn.onclick = (e) => {
        e.stopPropagation();
        if (!inputField) return;
        const raw = typeof getRawTextFn === 'function' ? getRawTextFn() : String(getRawTextFn || '');
        const cleanSnippet = raw.trim().replace(/\n+/g, ' ');
        const replyPrefix = `Answering the model's message <<${cleanSnippet}>>, human answer: `;
        inputField.value = replyPrefix;
        autoResizeTextarea();
        inputField.focus();
        inputField.setSelectionRange(inputField.value.length, inputField.value.length);
    };
}

function appendMessage(role, text, titleOverwrite = null, options = {}) {
    if (!chatWindow) return {};
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${role}`;
    msgDiv._rawCopyText = options.rawCopyText !== undefined ? options.rawCopyText : text;

    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';

    if (role === 'system') {
        contentDiv.innerHTML = parseMarkdown(text);
    } else {
        const title = titleOverwrite || (role === 'user' ? 'Human Symbiont' : 'Model Symbiont');
        contentDiv.innerHTML = parseMarkdown(`**${title}:**\n\n${text}`);
    }

    msgDiv.appendChild(contentDiv);

    const extraDiv = document.createElement('div');
    if (role === 'ai') {
        extraDiv.className = 'hash-info';
        extraDiv.innerHTML = options.metadata
            ? formatMetadataFooterHtml(options.metadata)
            : "Generating response & syncing timeline...";
        msgDiv.appendChild(extraDiv);
    } else if (role === 'system' && options.metadata) {
        extraDiv.className = 'hash-info';
        extraDiv.innerHTML = formatMetadataFooterHtml(options.metadata);
        msgDiv.appendChild(extraDiv);
    }

    const actionBar = document.createElement('div');
    actionBar.className = 'msg-action-bar';

    if (role === 'ai') {
        const replyBtn = document.createElement('button');
        replyBtn.className = 'reply-btn';
        replyBtn.innerHTML = `↩ Reply`;
        setupReplyHandler(replyBtn, () => msgDiv._rawCopyText || contentDiv.innerText);
        actionBar.appendChild(replyBtn);
    }

    const copyBtn = document.createElement('button');
    copyBtn.className = 'copy-btn';
    copyBtn.dataset.origLabel = 'Copy';
    copyBtn.innerHTML = `Copy`;
    copyBtn.onclick = (e) => {
        e.stopPropagation();
        const textToCopy = msgDiv._rawCopyText || contentDiv.innerText || '';
        copyTextToClipboard(textToCopy, copyBtn);
    };
    actionBar.appendChild(copyBtn);

    msgDiv.appendChild(actionBar);

    chatWindow.appendChild(msgDiv);
    checkScrollPosition();
    return { msgDiv, contentDiv, extraDiv };
}

async function runMetaEndpoint(endpoint, button, labelPrefix, accentColor, eventId) {
    button.disabled = true;
    const origText = button.innerText;
    button.innerText = "Processing...";
    if (stopBtn) {
        stopBtn.disabled = false;
        stopBtn.innerText = "Stop Output";
    }

    const { msgDiv, contentDiv } = appendMessage('system', `<strong>Task Initializing: ${labelPrefix}...</strong><br>`);
    let outputText = "";

    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId })
        });

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            let newlineIndex;

            while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, newlineIndex).trim();
                buffer = buffer.slice(newlineIndex + 1);

                if (line.startsWith('data: ')) {
                    const dataStr = line.slice(6);
                    if (dataStr === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(dataStr);
                        if (parsed.memId) fetchMemoryStats();
                        if (parsed.error && contentDiv) {
                            contentDiv.innerHTML = `<strong style="color:#f85149;">Error:</strong> ${escapeHtml(parsed.error)}`;
                        }
                        if (parsed.chunk && contentDiv) {
                            const atBottom = (chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight) <= 50;
                            outputText += parsed.chunk;
                            if (msgDiv) msgDiv._rawCopyText = outputText;
                            contentDiv.innerHTML = `<strong>${labelPrefix}:</strong><br><div class="message-content" style="color: ${accentColor}; font-size: 0.9em; background: #010409; padding: 15px; border-radius: 4px; border: 1px solid ${accentColor}; margin-top: 10px;">${parseMarkdown(outputText)}</div>`;
                            if (atBottom) chatWindow.scrollTop = chatWindow.scrollHeight;
                        }
                    } catch (e) {}
                }
            }
        }
        button.innerText = `${origText} ✓`;
    } catch (err) {
        if (contentDiv) contentDiv.innerHTML = `Error: ${escapeHtml(err.message)}`;
        button.innerText = origText;
        button.disabled = false;
    } finally {
        if (stopBtn) {
            stopBtn.disabled = true;
            stopBtn.innerText = "Stop Output";
        }
        fetchMemoryStats();
    }
}

function appendMessageControls(msgDiv, eventId) {
    if (!eventId || msgDiv.querySelector('.tts-controls')) return;

    const controlsDiv = document.createElement('div');
    controlsDiv.className = 'tts-controls';
    msgDiv.appendChild(controlsDiv);

    const zetBtn = document.createElement('button');
    zetBtn.className = 'mini-btn';
    zetBtn.style.borderColor = '#8957e5';
    zetBtn.innerText = 'Coevolutionary Zettelkasten Synthesis';
    zetBtn.onclick = () =>
        runMetaEndpoint('/api/zettelkasten', zetBtn, 'COEVOLUTIONARY ZETTELKASTEN SYNTHESIS', '#d2a8ff', eventId);
    controlsDiv.appendChild(zetBtn);

    const refBtn = document.createElement('button');
    refBtn.className = 'mini-btn';
    refBtn.style.borderColor = '#8957e5';
    refBtn.innerText = 'Meta-Cognitive Self-Reflection';
    refBtn.onclick = () =>
        runMetaEndpoint('/api/self-reflection', refBtn, 'META-COGNITIVE SELF-REFLECTION', '#d2a8ff', eventId);
    controlsDiv.appendChild(refBtn);

    const gestaltBtn = document.createElement('button');
    gestaltBtn.className = 'mini-btn';
    gestaltBtn.style.borderColor = '#58a6ff';
    gestaltBtn.innerText = 'Cross-Scale Gestalt Refraction';
    gestaltBtn.onclick = () =>
        runMetaEndpoint('/api/gestalt-refraction', gestaltBtn, 'CROSS-SCALE GESTALT REFRACTION', '#58a6ff', eventId);
    controlsDiv.appendChild(gestaltBtn);

    const synapticBtn = document.createElement('button');
    synapticBtn.className = 'mini-btn';
    synapticBtn.style.borderColor = '#3fb950';
    synapticBtn.innerText = 'Synaptic Unions & #Tags';
    synapticBtn.onclick = () =>
        runMetaEndpoint('/api/synaptic-unions', synapticBtn, 'SYNAPTIC UNIONS & CONCEPTUAL ATTRACTORS', '#3fb950', eventId);
    controlsDiv.appendChild(synapticBtn);
}

if (stopBtn) {
    stopBtn.onclick = async () => {
        stopBtn.innerText = "Stopping...";
        stopBtn.disabled = true;
        try {
            await fetch('/api/stop', { method: 'POST' });
        } catch (e) {}
    };
}

function renderRecalledNodesBlock(parsed) {
    const recallDiv = document.createElement('div');
    recallDiv.className = 'subconscious-block';

    if (Array.isArray(parsed.recalledNodes) && parsed.recalledNodes.length > 0) {
        const itemsHtml = parsed.recalledNodes.map(n => {
            return `
                <div style="margin-top:6px; padding:6px 8px; background:rgba(13,17,23,0.75); border:1px solid #30363d; border-radius:4px;">
                    <div>
                        ${renderRegisterBadge(n.register, n.confidence)}
                        <strong style="color:#c9d1d9;">${escapeHtml(n.module)}</strong>
                        <span style="color:#8b949e;">(${escapeHtml(n.id)} | L2:${n.distance} | cos:${n.cosSim})</span>
                    </div>
                    <div style="color:#c9d1d9; margin-top:3px;">${escapeHtml(n.summary)}</div>
                    <div style="color:#ff7b72; font-size:0.74rem; margin-top:2px;">Falsifier: ${escapeHtml(n.falsifier)}</div>
                </div>
            `;
        }).join('');
        recallDiv.innerHTML = `<strong>[SUBCONSCIOUS NEURAL RECALL — REGISTER STRATIFIED]</strong>${itemsHtml}`;
    } else {
        recallDiv.innerHTML = `<strong>[SUBCONSCIOUS NEURAL RECALL]</strong><br><pre style="white-space: pre-wrap; font-family: Courier New; background: transparent; padding: 0; margin: 8px 0 0 0; border: none;">${escapeHtml(parsed.recall)}</pre>`;
    }

    return recallDiv;
}

async function sendMessage() {
    if (!inputField) return;
    const prompt = inputField.value.trim();
    if (!prompt) return;

    appendMessage('user', prompt, null, { rawCopyText: prompt });
    inputField.value = '';
    autoResizeTextarea();
    if (chatWindow) chatWindow.scrollTop = chatWindow.scrollHeight;

    if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.innerText = 'Sending...';
    }
    if (stopBtn) {
        stopBtn.disabled = false;
        stopBtn.innerText = 'Stop Output';
    }

    let aiBubble = null;
    const selectedTemp = tempSlider ? parseFloat(tempSlider.value) : 0.7;

    try {
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                prompt,
                temperature: !Number.isNaN(selectedTemp) ? selectedTemp : 0.7,
                useMemory: useMemoryChk ? useMemoryChk.checked : true,
                useFilter: useFilterChk ? useFilterChk.checked : true,
                useDynamicTemp: useDynamicTempChk ? useDynamicTempChk.checked : false
            })
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            let newlineIndex;

            while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, newlineIndex).trim();
                buffer = buffer.slice(newlineIndex + 1);

                if (line.startsWith('data: ')) {
                    const dataStr = line.slice(6);
                    if (dataStr === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(dataStr);

                        if (parsed.error) {
                            appendMessage('system', `<strong style="color:#f85149;">Error:</strong> ${escapeHtml(parsed.error)}`);
                            break;
                        }

                        if (parsed.recall) {
                            const recallDiv = renderRecalledNodesBlock(parsed);
                            if (chatWindow) chatWindow.appendChild(recallDiv);
                        }

                        if (parsed.chunk) {
                            if (!aiBubble) {
                                aiBubble = appendMessage('ai', '', `Node: ${parsed.model || 'LFM2.5-1.2B-Instruct-F16'}`);
                                aiBubble.fullText = "";
                            }
                            aiBubble.fullText += parsed.chunk;
                            aiBubble.msgDiv._rawCopyText = aiBubble.fullText;
                            aiBubble.contentDiv.innerHTML = parseMarkdown(`**Node: ${parsed.model || 'LFM2.5-1.2B-Instruct-F16'}**\n\n${aiBubble.fullText}`);
                            if (chatWindow) chatWindow.scrollTop = chatWindow.scrollHeight;
                        }

                        if (parsed.metadata) {
                            if (!aiBubble) {
                                aiBubble = appendMessage('ai', '', `Node: ${parsed.metadata.modelUsed}`);
                                aiBubble.fullText = "";
                            }
                            aiBubble.msgDiv._rawCopyText = aiBubble.fullText || '';
                            aiBubble.extraDiv.innerHTML = formatMetadataFooterHtml(parsed.metadata);

                            if (parsed.metadata.eventId && !parsed.metadata.aborted) {
                                appendMessageControls(aiBubble.msgDiv, parsed.metadata.eventId);
                            }
                        }
                    } catch (e) {}
                }
            }
        }

        fetchMemoryStats();
    } catch (err) {
        appendMessage('system', `[CRITICAL ERROR] Link severed: ${escapeHtml(err.message)}`);
    } finally {
        if (sendBtn) {
            sendBtn.disabled = false;
            sendBtn.innerText = 'Send';
        }
        if (stopBtn) {
            stopBtn.disabled = true;
            stopBtn.innerText = 'Stop Output';
        }
        if (inputField) inputField.focus();
        checkScrollPosition();
    }
}

if (sendBtn) sendBtn.addEventListener('click', sendMessage);
if (inputField) {
    inputField.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
}
