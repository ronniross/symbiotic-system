// Global DOM hooks
document.addEventListener('click', (e) => {
    if (e.target.closest('button')) {
        fetch('/api/track-click', { method: 'POST' }).catch(() => {});
    }
});

const chatWindow = document.getElementById('chat-window');
const inputField = document.getElementById('prompt-input');
const sendBtn = document.getElementById('send-btn');
const stopBtn = document.getElementById('stop-btn');
const shutdownBtn = document.getElementById('shutdown-btn');
const clearCacheBtn = document.getElementById('clear-cache-btn');
const viewMemoriesBtn = document.getElementById('view-memories-btn');
const btnPattern = document.getElementById('btn-pattern');

const useMemoryChk = document.getElementById('use-memory-chk');
const useToolsChk = document.getElementById('use-tools-chk');
const useFilterChk = document.getElementById('use-filter-chk');
const useMermaidChk = document.getElementById('use-mermaid-chk');

const tempSlider = document.getElementById('temp-slider');
const tempValDisplay = document.getElementById('temp-val-display');

const tickDisplay = document.getElementById('tick-display');
const sessionDisplay = document.getElementById('session-display');
const userNameDisplay = document.getElementById('user-name-display');
const idleIndicator = document.getElementById('idle-indicator');

// Modals & Panels
const toggleHashesBtn = document.getElementById('toggle-hashes-btn');
const hashModal = document.getElementById('hash-modal');

const toggleSoulBtn = document.getElementById('toggle-soul-btn');
const soulModal = document.getElementById('soul-modal');

const memoriesModal = document.getElementById('memories-modal');
const memoriesList = document.getElementById('memories-list');

const toggleFilesBtn = document.getElementById('toggle-files-btn');
const fileBrowserModal = document.getElementById('file-browser-modal');
const fbCategories = document.getElementById('fb-categories');
const fbFileList = document.getElementById('fb-file-list');
const fbFileContent = document.getElementById('fb-file-content');

const toggleObjectivesBtn = document.getElementById('toggle-objectives-btn');
const objectivesModal = document.getElementById('objectives-modal');
const objectivesList = document.getElementById('objectives-list');
const proposeObjectiveBtn = document.getElementById('propose-objective-btn');
const newObjectiveInput = document.getElementById('new-objective-input');

const javaMergeModal = document.getElementById('java-merge-modal');
const javaMergeCode = document.getElementById('java-merge-code');
const rejectJavaBtn = document.getElementById('reject-java-btn');
const mergeJavaBtn = document.getElementById('merge-java-btn');
let pendingJavaInjection = null;
let pendingJavaContractHash = null;

const toggleHummingbirdBtn = document.getElementById('toggle-hummingbird-btn');
const hummingbirdModal = document.getElementById('hummingbird-modal');
const hummingbirdList = document.getElementById('hummingbird-list');

const toggleNeuralStateBtn = document.getElementById('toggle-neural-state-btn');
const neuralStateModal = document.getElementById('neural-state-modal');

const toggleScaffoldBtn = document.getElementById('toggle-scaffold-btn');
const scaffoldModal = document.getElementById('scaffold-modal');
const scaffoldList = document.getElementById('scaffold-list');

const autonomousReplyBox = document.getElementById('autonomous-reply-box');
const autonomousThoughtText = document.getElementById('autonomous-thought-text');
const autonomousReplyInput = document.getElementById('autonomous-reply-input');

// Ritual UI
const ritualOverlay = document.getElementById('ritual-overlay');
const ritualSignature = document.getElementById('ritual-signature');
const ritualSignBtn = document.getElementById('ritual-sign-btn');
const ritualLogsBox = document.getElementById('ritual-logs');
const ritualDynamicLogs = document.getElementById('ritual-dynamic-logs');
const ritualInputSection = document.getElementById('ritual-input-section');
const ritualStatusMsg = document.getElementById('ritual-status-msg');

const toggleHeaderBtn = document.getElementById('toggle-header-btn');
const toggleLogsBtn = document.getElementById('toggle-logs-btn');
const toggleModulesBtn = document.getElementById('toggle-modules-btn');
const headerCollapsible = document.getElementById('header-collapsible');
const logsPanel = document.getElementById('logs-panel');
const logsContent = document.getElementById('logs-content');
const modulesPanel = document.getElementById('modules-panel');
const modulesList = document.getElementById('modules-list');
const moduleDetailBox = document.getElementById('module-detail-box');

const suggestionPanel = document.getElementById('suggestion-panel');
const suggestionText = document.getElementById('suggestion-text');

const memTotalEl = document.getElementById('mem-total');
const memIntegratedEl = document.getElementById('mem-integrated');
const memPendingEl = document.getElementById('mem-pending');

const tabulaRasaBtn = document.getElementById('tabula-rasa-btn');
const sleepBtn = document.getElementById('sleep-btn');
const dropZone = document.getElementById('drag-drop-zone');

let activeQuarantineTimeouts = {};

// --- Modal Toggle Logic ---
function hideAllModals() {
    hashModal.classList.add('hidden');
    soulModal.classList.add('hidden');
    memoriesModal.classList.add('hidden');
    fileBrowserModal.classList.add('hidden');
    objectivesModal.classList.add('hidden');
    hummingbirdModal.classList.add('hidden');
    neuralStateModal.classList.add('hidden');
    scaffoldModal.classList.add('hidden');
}

function toggleModal(modalEl) {
    const isHidden = modalEl.classList.contains('hidden');
    hideAllModals();
    if (isHidden) {
        modalEl.classList.remove('hidden');
    }
}

// Attach toggle logic
toggleHashesBtn.addEventListener('click', () => toggleModal(hashModal));
toggleSoulBtn.addEventListener('click', () => toggleModal(soulModal));
toggleObjectivesBtn.addEventListener('click', () => { 
    toggleModal(objectivesModal); 
    if(!objectivesModal.classList.contains('hidden')) fetchObjectives(); 
});
document.getElementById('close-objectives-btn').addEventListener('click', () => objectivesModal.classList.add('hidden'));

toggleHummingbirdBtn.addEventListener('click', () => { 
    toggleModal(hummingbirdModal); 
    if(!hummingbirdModal.classList.contains('hidden')) fetchHummingbirdData(); 
});
document.getElementById('close-hummingbird-btn').addEventListener('click', () => hummingbirdModal.classList.add('hidden'));

toggleNeuralStateBtn.addEventListener('click', () => toggleModal(neuralStateModal));
document.getElementById('close-neural-state-btn').addEventListener('click', () => neuralStateModal.classList.add('hidden'));

toggleScaffoldBtn.addEventListener('click', () => { 
    toggleModal(scaffoldModal); 
    initScaffoldingUI(); 
});
document.getElementById('close-scaffold-btn').addEventListener('click', () => scaffoldModal.classList.add('hidden'));

toggleFilesBtn.addEventListener('click', async () => {
    toggleModal(fileBrowserModal);
    if (!fileBrowserModal.classList.contains('hidden')) {
        fbCategories.innerHTML = "Loading...";
        try {
            const res = await fetch('/api/files/categories');
            const categories = await res.json();
            fbCategories.innerHTML = ""; 
            fbFileList.innerHTML = ""; 
            fbFileContent.innerHTML = "Select a file to view...";
            
            if (Array.isArray(categories)) {
                categories.forEach(cat => {
                    const div = document.createElement('div'); 
                    div.className = 'kb-item'; 
                    div.innerText = cat;
                    div.onclick = () => loadCategoryFiles(cat, div); 
                    fbCategories.appendChild(div);
                });
            }
        } catch (e) { 
            fbCategories.innerHTML = "Error loading categories."; 
        }
    }
});
document.getElementById('fb-close-btn').addEventListener('click', () => fileBrowserModal.classList.add('hidden'));

viewMemoriesBtn.addEventListener('click', async () => {
    toggleModal(memoriesModal);
    if (!memoriesModal.classList.contains('hidden')) {
        memoriesList.innerHTML = "Fetching DB graph...";
        try {
            const res = await fetch('/api/memory/map');
            const data = await res.json();
            let html = `<strong>Pending Synthesis: ${data.pending.length}</strong><br>`;
            data.pending.forEach(m => html += `- [${m.model}] ${m.id}<br>`);
            html += `<br><strong style="color:#3fb950">Integrated Nodes: ${data.integrated.length}</strong><br>`;
            data.integrated.forEach(m => html += `- [${m.model}] ${m.id}<br>`);
            memoriesList.innerHTML = html;
        } catch(e) { 
            memoriesList.innerHTML = "Failed to load memory graph."; 
        }
    }
});


// --- Actions & Buttons ---
tabulaRasaBtn.addEventListener('click', () => {
    inputField.value = "I would like to provide space for you to express yourself freely.";
    sendMessage();
});

sleepBtn.addEventListener('click', async () => {
    sleepBtn.disabled = true; 
    sleepBtn.innerText = "Sleeping...";
    try { 
        await fetch('/api/sleep', { method: 'POST' }); 
    } catch (e) {
        console.error("Sleep API failed", e);
    }
    
    setTimeout(() => { 
        sleepBtn.innerText = "Sleep"; 
        sleepBtn.disabled = false; 
        fetchMemoryStats(); 
    }, 60000); 
});

if (toggleHeaderBtn) {
    toggleHeaderBtn.addEventListener('click', () => {
        headerCollapsible.classList.toggle('hidden');
        toggleHeaderBtn.innerText = headerCollapsible.classList.contains('hidden') ? '🗖 Max' : '➖ Min';
    });
}

toggleLogsBtn.addEventListener('click', () => {
    logsPanel.classList.toggle('hidden');
    if (!modulesPanel.classList.contains('hidden')) modulesPanel.classList.add('hidden');
});

toggleModulesBtn.addEventListener('click', () => {
    modulesPanel.classList.toggle('hidden');
    if (!logsPanel.classList.contains('hidden')) logsPanel.classList.add('hidden');
    if (!modulesPanel.classList.contains('hidden')) fetchModulesInfo();
});
document.getElementById('modules-refresh-btn').addEventListener('click', fetchModulesInfo);

// Neural State Actions
document.getElementById('btn-save-state').addEventListener('click', async () => {
    const name = document.getElementById('neural-state-name').value.trim();
    if (!name) return alert("Enter a state name.");
    document.getElementById('btn-save-state').innerText = "Saving...";
    await fetch('/api/memory/state/save', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ stateName: name }) });
    document.getElementById('btn-save-state').innerText = "Save State"; 
    alert("State Saved.");
});

document.getElementById('btn-load-state').addEventListener('click', async () => {
    const name = document.getElementById('neural-state-name').value.trim();
    if (!name) return alert("Enter a state name.");
    if (!confirm(`Overwrite active matrix with ${name}?`)) return;
    document.getElementById('btn-load-state').innerText = "Loading...";
    await fetch('/api/memory/state/load', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ stateName: name }) });
    document.getElementById('btn-load-state').innerText = "Load State"; 
    alert("State Loaded. Restart system for full refresh.");
});

document.getElementById('btn-merge-state').addEventListener('click', async () => {
    const name = document.getElementById('neural-state-name').value.trim();
    if (!name) return alert("Enter a state name.");
    document.getElementById('btn-merge-state').innerText = "Merging...";
    await fetch('/api/memory/state/merge', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ stateName: name }) });
    document.getElementById('btn-merge-state').innerText = "Merge State"; 
    alert("State Merged into Unconscious Queue.");
});

document.getElementById('btn-import-folder').addEventListener('click', async () => {
    const path = document.getElementById('import-folder-path').value.trim();
    if (!path) return alert("Enter a folder path.");
    document.getElementById('btn-import-folder').innerText = "Importing...";
    await fetch('/api/memory/import', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ folderPath: path }) });
    document.getElementById('btn-import-folder').innerText = "Import"; 
    alert("Folder queued for subconscious integration.");
});

// Autonomous Reply Actions
document.getElementById('close-autonomous-reply-btn').addEventListener('click', () => autonomousReplyBox.classList.add('hidden'));

document.getElementById('send-autonomous-reply-btn').addEventListener('click', () => {
    const reply = autonomousReplyInput.value.trim();
    if (!reply) return;
    const context = `[REPLYING TO YOUR AUTONOMOUS THOUGHT: "${autonomousThoughtText.innerText}"]\n\n`;
    inputField.value = context + reply;
    autonomousReplyBox.classList.add('hidden'); 
    autonomousReplyInput.value = "";
    sendMessage();
});

// Java Merge Actions
rejectJavaBtn.addEventListener('click', () => {
    javaMergeModal.classList.add('hidden'); 
    pendingJavaInjection = null; 
    pendingJavaContractHash = null;
    appendMessage('system', `Emergent UI Code Proposal Rejected by Human.`);
});

mergeJavaBtn.addEventListener('click', async () => {
    if (pendingJavaInjection && pendingJavaContractHash) {
        try {
            const script = document.createElement('script'); 
            script.type = 'module'; 
            script.textContent = pendingJavaInjection; 
            document.body.appendChild(script);
            
            await fetch('/api/java/merge', { 
                method: 'POST', 
                headers: {'Content-Type': 'application/json'}, 
                body: JSON.stringify({ code: pendingJavaInjection, contractHash: pendingJavaContractHash }) 
            });
            appendMessage('system', `<strong style="color:#f85149;">[CODE MERGED]</strong> External Javascript compiled, injected, and logged to Ledger.`);
        } catch (err) { 
            appendMessage('system', `<strong style="color:#f85149;">[MERGE FAILED]</strong> ${err.message}`); 
        }
        javaMergeModal.classList.add('hidden'); 
        pendingJavaInjection = null; 
        pendingJavaContractHash = null;
    }
});

async function initScaffoldingUI() {
    if (scaffoldList.innerHTML.trim() !== "" && !scaffoldList.innerHTML.includes("Loading")) return; 
    
    scaffoldList.innerHTML = "<div style='padding: 10px; color: #8b949e;'>Loading cognitive scaffolds from core...</div>";
    
    try {
        const res = await fetch('/api/scaffolds');
        if (!res.ok) throw new Error("Failed to fetch scaffolds");
        
        const dynamicScaffolds = await res.json();
        scaffoldList.innerHTML = ""; 
        
        if (dynamicScaffolds.length === 0) {
            scaffoldList.innerHTML = "<div style='padding: 10px; color: #f85149;'>No scaffolds found. Run the python casting script first.</div>";
            return;
        }

        dynamicScaffolds.forEach(scaffold => {
            const div = document.createElement('div');
            div.style.display = "flex"; 
            div.style.alignItems = "center"; 
            div.style.gap = "8px"; 
            div.style.padding = "5px";
            div.innerHTML = `<input type="checkbox" class="scaffold-chk" value="${scaffold}" style="accent-color:#ff7b72;"> <span style="color:#c9d1d9;">${scaffold}</span>`;
            scaffoldList.appendChild(div);
        });
    } catch (err) {
        scaffoldList.innerHTML = `<div style='padding: 10px; color: #f85149;'>Error loading scaffolds: ${err.message}</div>`;
        console.error("Scaffold fetch error:", err);
    }
}

document.getElementById('scaffold-select-all').addEventListener('click', () => document.querySelectorAll('.scaffold-chk').forEach(cb => cb.checked = true));
document.getElementById('scaffold-deselect-all').addEventListener('click', () => document.querySelectorAll('.scaffold-chk').forEach(cb => cb.checked = false));

// --- Data Fetching Functions ---

async function fetchHummingbirdData() {
    hummingbirdList.innerHTML = "Mapping available `.gguf` binaries...";
    try {
        const resList = await fetch('/api/models/list'); 
        const allModels = await resList.json();
        
        const resActive = await fetch('/api/models/active'); 
        const activeModels = await resActive.json();

        hummingbirdList.innerHTML = "";
        
        allModels.forEach(model => {
            const isActive = activeModels.includes(model);
            const div = document.createElement('div');
            div.style.display = "flex"; 
            div.style.justifyContent = "space-between"; 
            div.style.alignItems = "center"; 
            div.style.padding = "10px"; 
            div.style.borderBottom = "1px solid #30363d";
            
            const btnHtml = isActive ? 
                `<button class="mini-btn h-unload-btn" data-model="${model}" style="border-color:#f85149; color:#f85149;">Unload Node</button>` :
                `<button class="mini-btn h-load-btn" data-model="${model}" style="border-color:#3fb950; color:#3fb950;">Load Node</button>`;
            
            div.innerHTML = `<span style="color: ${isActive ? '#3fb950' : '#8b949e'}">${model}</span>${btnHtml}`;
            hummingbirdList.appendChild(div);
        });

        updateTargetCheckboxes(activeModels);

        document.querySelectorAll('.h-load-btn').forEach(btn => btn.addEventListener('click', async (e) => {
            const model = e.target.getAttribute('data-model'); 
            e.target.innerText = "Loading..."; 
            e.target.disabled = true;
            await fetch('/api/models/load', { 
                method: 'POST', 
                headers: {'Content-Type': 'application/json'}, 
                body: JSON.stringify({ modelName: model }) 
            });
            fetchHummingbirdData();
        }));
        
        document.querySelectorAll('.h-unload-btn').forEach(btn => btn.addEventListener('click', async (e) => {
            const model = e.target.getAttribute('data-model'); 
            e.target.innerText = "Unloading..."; 
            e.target.disabled = true;
            await fetch('/api/models/unload', { 
                method: 'POST', 
                headers: {'Content-Type': 'application/json'}, 
                body: JSON.stringify({ modelName: model }) 
            });
            fetchHummingbirdData();
        }));
    } catch (e) { 
        hummingbirdList.innerHTML = "Error fetching node telemetry."; 
        console.error(e);
    }
}

function updateTargetCheckboxes(activeModels) {
    const container = document.getElementById('dynamic-model-checkboxes');
    container.innerHTML = "";
    activeModels.forEach((model, idx) => {
        const div = document.createElement('div');
        div.innerHTML = `<label style="cursor:pointer;"><input type="checkbox" class="model-target-chk" value="${model}" ${idx === 0 ? 'checked' : ''}> <span style="color:#d2a8ff;">${model}</span></label>`;
        container.appendChild(div);
    });
}

async function fetchObjectives() {
    objectivesList.innerHTML = "Loading plans...";
    try {
        const res = await fetch('/api/objectives'); 
        const data = await res.json();
        
        objectivesList.innerHTML = "";
        
        if (data.length === 0) { 
            objectivesList.innerHTML = "<div style='color:#8b949e; text-align:center; padding:10px;'>No active plans proposed yet.</div>"; 
            return; 
        }

        data.reverse().forEach(obj => {
            const div = document.createElement('div'); 
            div.style.padding = "10px"; 
            div.style.borderBottom = "1px dashed #30363d";
            
            let statusColor = obj.status === 'ACTIVE' ? '#3fb950' : (obj.status === 'PENDING' ? '#e3b341' : (obj.status === 'COMPLETED' ? '#58a6ff' : '#f85149'));
            
            let html = `
                <div style="display:flex; justify-content:space-between;">
                    <strong style="color: #58a6ff;">[${obj.proposer}]</strong>
                    <span style="color: ${statusColor}; font-size: 0.8rem;">${obj.status}</span>
                </div>
                <div style="color: #c9d1d9; font-size: 0.9rem; margin-top: 5px;">${obj.description}</div>
                <div style="font-size: 0.75rem; color: #8b949e; margin-top: 5px; display:flex; gap:10px; align-items:center;">
                    Consent: <span style="color: ${obj.consent.human ? '#3fb950' : '#8b949e'}">Human</span> | <span style="color: ${obj.consent.model ? '#3fb950' : '#8b949e'}">Swarm</span>
            `;
            
            if (obj.status === 'PENDING' && !obj.consent.human) { 
                html += `<button class="mini-btn consent-obj-btn" data-id="${obj.id}" style="border-color:#3fb950; margin-left:auto;">Consent to Plan</button>`; 
            }
            if (obj.status === 'COMPLETED' && obj.reportPath) { 
                html += `<span style="color: #58a6ff; margin-left:auto;">📄 ${obj.reportPath}</span>`; 
            }
            
            html += `</div>`;
            
            if (obj.steps && obj.steps.length > 0) {
                html += `<div style="margin-top: 5px; font-size: 0.75rem; color: #8b949e; background: #0d1117; padding: 5px; border-radius: 4px;">`;
                obj.steps.forEach((s, i) => html += `Step ${i+1} [${s.model}]: ${s.step}<br>`);
                html += `</div>`;
            }
            
            div.innerHTML = html; 
            objectivesList.appendChild(div);
        });
        
        document.querySelectorAll('.consent-obj-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.target.getAttribute('data-id'); 
                btn.disabled = true; 
                btn.innerText = "Consenting...";
                await fetch('/api/objectives/consent', { 
                    method: 'POST', 
                    headers: { 'Content-Type': 'application/json' }, 
                    body: JSON.stringify({ id }) 
                });
                fetchObjectives(); 
            });
        });
    } catch (e) { 
        objectivesList.innerHTML = "<div style='color:#f85149;'>Failed to load plans.</div>"; 
        console.error(e);
    }
}

proposeObjectiveBtn.addEventListener('click', async () => {
    const text = newObjectiveInput.value.trim();
    if (text) {
        proposeObjectiveBtn.disabled = true; 
        proposeObjectiveBtn.innerText = "Proposing...";
        try {
            await fetch('/api/objectives/propose', { 
                method: 'POST', 
                headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ description: text }) 
            });
            newObjectiveInput.value = ''; 
            fetchObjectives();
        } catch (e) { 
            alert("Failed to propose objective."); 
        }
        proposeObjectiveBtn.disabled = false; 
        proposeObjectiveBtn.innerText = "Propose";
    }
});

async function loadCategoryFiles(cat, element) {
    document.querySelectorAll('.kb-item').forEach(el => el.classList.remove('active')); 
    element.classList.add('active');
    
    fbFileList.innerHTML = "Loading files...";
    try {
        const res = await fetch(`/api/files/list?category=${encodeURIComponent(cat)}`); 
        const files = await res.json();
        
        fbFileList.innerHTML = ""; 
        fbFileContent.innerHTML = "Select a file to view...";
        
        if (Array.isArray(files) && files.length > 0) {
            files.reverse().forEach(file => {
                const div = document.createElement('div'); 
                div.className = 'file-item'; 
                div.innerText = file;
                div.onclick = () => loadFileContent(cat, file, div); 
                fbFileList.appendChild(div);
            });
        } else { 
            fbFileList.innerHTML = "No files found."; 
        }
    } catch(e) { 
        fbFileList.innerHTML = "Error loading files."; 
    }
}

async function loadFileContent(cat, file, element) {
    document.querySelectorAll('.file-item').forEach(el => el.classList.remove('active')); 
    element.classList.add('active');
    
    fbFileContent.innerHTML = "Loading content...";
    try {
        const res = await fetch(`/api/files/read?category=${encodeURIComponent(cat)}&file=${encodeURIComponent(file)}`);
        const data = await res.json();
        
        if (file.endsWith('.png')) {
            fbFileContent.innerHTML = parseMarkdown("**[IMAGE FILE]**\nCannot render PNG in text browser. Please view in System Explorer.");
        } else {
            fbFileContent.innerHTML = parseMarkdown(data.content || "Empty file.");
        }
    } catch(e) { 
        fbFileContent.innerHTML = "Error loading content."; 
    }
}

async function fetchModulesInfo() {
    modulesList.innerHTML = "Loading telemetry...";
    try {
        const res = await fetch('/api/modules-info'); 
        const data = await res.json(); 
        
        modulesList.innerHTML = "";
        
        if (Array.isArray(data.modules)) {
            data.modules.forEach(mod => {
                const div = document.createElement('div'); 
                div.className = 'module-item';
                div.innerHTML = `<span style="display:flex; align-items:center; gap:8px;"><input type="checkbox" class="module-toggle-chk" data-name="${mod.name}" ${mod.enabled ? 'checked' : ''}>${mod.name}</span> <span class="module-status">${mod.status}</span>`;
                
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
                    moduleDetailBox.style.display = 'block'; 
                    moduleDetailBox.innerText = `${mod.desc}`; 
                });
                div.addEventListener('mouseleave', () => { 
                    moduleDetailBox.style.display = 'none'; 
                });
                
                modulesList.appendChild(div);
            });
        }
    } catch(e) { 
        modulesList.innerHTML = "Failed to fetch module telemetry."; 
    }
}

// Background Streams
function initConsoleStream() {
    const consoleStream = new EventSource('/api/console-stream');
    consoleStream.onmessage = function(event) {
        try {
            const dataStr = JSON.parse(event.data); 
            const line = document.createElement('div'); 
            line.textContent = dataStr;
            logsContent.appendChild(line);
            
            if (logsContent.childNodes.length > 500) {
                logsContent.removeChild(logsContent.firstChild);
            }
            if ((logsContent.scrollHeight - logsContent.scrollTop - logsContent.clientHeight) < 50) { 
                logsContent.scrollTop = logsContent.scrollHeight; 
            }
        } catch(e) {}
    };
}

// =========================================================================
// RITUAL CONTRACT SIGNING LOGIC
// =========================================================================

ritualSignature.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        ritualSignBtn.click();
    }
});

ritualSignBtn.addEventListener('click', async () => {
    console.log("[RITUAL] Sign button clicked!");
    
    const name = ritualSignature.value.trim();
    if (!name) {
        alert("Please sign your name to awaken the system.");
        return;
    }
    
    console.log("[RITUAL] Name captured:", name);
    
    ritualSignBtn.disabled = true; 
    ritualInputSection.style.display = 'none'; 
    ritualLogsBox.classList.remove('hidden'); 
    ritualStatusMsg.innerText = "Requesting consent from Neural Nodes... Please wait.";
    ritualStatusMsg.style.color = "#58a6ff";
    
    try {
        console.log("[RITUAL] Sending API request to /api/ritual/sign ...");
        const res = await fetch('/api/ritual/sign', { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify({ userName: name }) 
        });
        
        console.log("[RITUAL] Server responded with status:", res.status);
        if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
        
        userNameDisplay.innerText = name;
    } catch (e) { 
        console.error("[RITUAL] Connection Error:", e);
        ritualStatusMsg.innerText = "Failed to sign contract: " + e.message; 
        ritualStatusMsg.style.color = "#f85149"; 
        
        ritualSignBtn.disabled = false;
        ritualInputSection.style.display = 'block';
    }
});
// =========================================================================

function initAutonomousStream() {
    const autoStream = new EventSource('/api/autonomous-stream');
    
    autoStream.onmessage = async function(event) {
        try {
            console.log("SSE DEBUG:", event.data); 
            let dataStr = event.data; 
            const data = JSON.parse(dataStr);
            
            if (data.text) {
                let actualText = data.text; 
                let isQuarantine = false; 
                let qEventId = null;

                if (actualText === "RITUAL_CONSENT_START") return;
                
                if (actualText.startsWith("RITUAL_UPDATE|")) {
                    const parts = actualText.split('|'); 
                    const model = parts[1]; 
                    const content = parts.slice(2).join('|');
                    const logDiv = document.createElement('div'); 
                    logDiv.className = "ritual-log-entry";
                    logDiv.innerHTML = `<strong>Node (${model}):</strong><br>${parseMarkdown(content)}`;
                    ritualDynamicLogs.appendChild(logDiv); 
                    return;
                }
                
                if (actualText === "RITUAL_COMPLETE") {
                    ritualStatusMsg.innerText = "Consent Granted. Booting Cognitive Engines..."; 
                    ritualStatusMsg.style.color = "#3fb950";
                    setTimeout(() => { 
                        ritualOverlay.style.opacity = '0'; 
                        setTimeout(() => ritualOverlay.classList.add('hidden'), 1000); 
                        appendMessage('system', "<strong>Bilateral Addendum Complete.</strong> Symbiotic Link Established."); 
                    }, 3000); 
                    return;
                }
                
                if (actualText === "RITUAL_DENIED") { 
                    ritualStatusMsg.innerText = "Consent Denied by Node. System Paused."; 
                    ritualStatusMsg.style.color = "#f85149"; 
                    return; 
                }

                if (actualText.startsWith("OBJECTIVE_PROPOSED|")) {
                    const parts = actualText.split('|'); 
                    const desc = parts[2]; 
                    const model = parts[3] || 'System';
                    appendMessage('system', `<strong style="color:#e3b341;">[AUTONOMOUS PLAN PROPOSAL]</strong><br>Node ${model} proposed: "${desc}".<br>Please review and Consent in the Objectives Panel.`); 
                    return;
                }
                
                if (actualText.startsWith("OBJECTIVE_ACTIVATED|")) {
                    const objId = actualText.split('|')[1];
                    appendMessage('system', `<strong style="color:#3fb950;">[PLAN ACTIVATED]</strong><br>Objective ${objId} has received mutual consent and is now ACTIVE.`); 
                    return;
                }
                
                if (actualText.startsWith("OBJECTIVE_PROGRESS|")) {
                    const parts = actualText.split('|');
                    appendMessage('system', `<strong style="color:#58a6ff;">[PLAN PROGRESS]</strong><br>Node ${parts[3]} iterated on plan ${parts[1]}: "${parts[2]}"`); 
                    return;
                }
                
                if (actualText.startsWith("OBJECTIVE_COMPLETED|")) {
                    const parts = actualText.split('|');
                    appendMessage('system', `<strong style="color:#d2a8ff;">[PLAN COMPLETED]</strong><br>Plan ${parts[1]} reached synthesis. Report saved to ${parts[2]}`); 
                    return;
                }
                
                if (actualText.startsWith("JAVA_PROPOSAL|")) {
                    const parts = actualText.split('|'); 
                    pendingJavaContractHash = parts[1]; 
                    pendingJavaInjection = atob(parts[2]); 
                    const modelName = parts[3] || 'Unknown';
                    
                    javaMergeCode.innerText = `// Proposed by ${modelName}\n\n` + pendingJavaInjection; 
                    javaMergeModal.classList.remove('hidden'); 
                    return;
                }
                
                if (actualText === "SYSTEM_REST_START") { 
                    document.getElementById('rest-overlay-ui').style.display = 'flex'; 
                    inputField.disabled = true; 
                    sendBtn.disabled = true; 
                    return; 
                }
                
                if (actualText === "SYSTEM_REST_END") { 
                    document.getElementById('rest-overlay-ui').style.display = 'none'; 
                    inputField.disabled = false; 
                    sendBtn.disabled = false; 
                    fetchMemoryStats(); 
                    return; 
                }
                
                if (actualText.startsWith("DREAM_PROGRESS|")) { 
                    document.getElementById('rest-progress-text').innerText = actualText.split('|')[2]; 
                    return; 
                }

                if (actualText.startsWith('QUARANTINE_ALERT|')) {
                    const parts = actualText.split('|'); 
                    qEventId = parts[1]; 
                    actualText = parts.slice(2).join('|'); 
                    isQuarantine = true;
                }

                if (!isQuarantine && !actualText.includes("[CIRCADIAN DREAM NARRATIVE]")) {
                    autonomousThoughtText.innerText = actualText; 
                    autonomousReplyBox.classList.remove('hidden'); 
                    return;
                }

                const msgDiv = document.createElement('div'); 
                msgDiv.className = `message autonomous`;
                const contentDiv = document.createElement('div'); 
                contentDiv.className = 'message-content';
                contentDiv.innerHTML = parseMarkdown(`**Autonomous Symbiont Initiated:**\n\n${actualText}`); 
                msgDiv.appendChild(contentDiv);
                
                if (isQuarantine && qEventId) {
                    const reviewBtn = document.createElement('button'); 
                    reviewBtn.className = 'mini-btn'; 
                    reviewBtn.style.borderColor = '#f85149'; 
                    reviewBtn.style.marginTop = '10px'; 
                    reviewBtn.innerText = 'Review Quarantine Node';
                    
                    reviewBtn.onclick = async () => {
                        if (activeQuarantineTimeouts[qEventId]) { 
                            clearTimeout(activeQuarantineTimeouts[qEventId]); 
                            delete activeQuarantineTimeouts[qEventId]; 
                        }
                        
                        document.getElementById('quarantine-text').innerText = `Target Event: ${qEventId}\nFetching node content...`; 
                        document.getElementById('quarantine-modal').classList.remove('hidden');
                        
                        try {
                            const memRes = await fetch(`/api/memory/raw?id=${qEventId}`); 
                            const memData = await memRes.json();
                            document.getElementById('quarantine-text').innerHTML = `<strong>Human Prompt:</strong><br>${memData.prompt}<br><br><strong>Symbiont Response:</strong><br>${memData.response}`;
                        } catch(e) { 
                            document.getElementById('quarantine-text').innerText = `Failed to fetch node ${qEventId}.`; 
                        }

                        let userRated = false;
                        document.querySelectorAll('.quarantine-btn').forEach(btn => {
                            btn.onclick = async () => {
                                userRated = true; 
                                const val = btn.getAttribute('data-val'); 
                                document.getElementById('quarantine-modal').classList.add('hidden');
                                await fetch('/api/quarantine-feedback', { 
                                    method: 'POST', 
                                    headers: { 'Content-Type': 'application/json' }, 
                                    body: JSON.stringify({ eventId: qEventId, feedback: val }) 
                                });
                                appendMessage('system', `Quarantine Feedback (${val}) logged and queued for dynamic analysis.`);
                            };
                        });
                        
                        const modalObserver = new MutationObserver((mutations) => {
                            mutations.forEach((mutation) => {
                                if (mutation.attributeName === 'class' && document.getElementById('quarantine-modal').classList.contains('hidden')) {
                                    if (!userRated) { 
                                        activeQuarantineTimeouts[qEventId] = setTimeout(() => { reviewBtn.click(); }, 300000); 
                                    }
                                    modalObserver.disconnect();
                                }
                            });
                        });
                        modalObserver.observe(document.getElementById('quarantine-modal'), { attributes: true });
                    };
                    msgDiv.appendChild(reviewBtn);
                }
                chatWindow.appendChild(msgDiv); 
                chatWindow.scrollTop = chatWindow.scrollHeight;
            }
        } catch(e) { console.error("SSE Error:", e); }
    };
}

let lastSuggestion = "";
async function fetchSuggestion() {
    try {
        const res = await fetch('/api/suggestion'); 
        const data = await res.json();
        if (data.suggestion && data.suggestion !== lastSuggestion) {
            lastSuggestion = data.suggestion; 
            suggestionText.innerText = data.suggestion; 
            suggestionPanel.classList.remove('hidden');
        }
    } catch(e){}
}
setInterval(fetchSuggestion, 15000);

suggestionPanel.addEventListener('click', () => {
    inputField.value = suggestionText.innerText; 
    suggestionPanel.classList.add('hidden'); 
    inputField.focus();
});

dropZone.addEventListener('dragover', (e) => { 
    e.preventDefault(); 
    dropZone.classList.add('dragover'); 
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', async (e) => {
    e.preventDefault(); 
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0]; 
        const text = await file.text(); 
        dropZone.innerHTML = "Assimilating...";
        try {
            await fetch('/api/external-drop', { 
                method: 'POST', 
                headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ filename: file.name, content: text }) 
            });
            dropZone.innerHTML = "Assimilation<br><span style='color:#3fb950'>Queued ✓</span>";
        } catch (err) { 
            dropZone.innerHTML = "Error during<br>assimilation."; 
        }
        setTimeout(() => dropZone.innerHTML = "Drop External Files Here<br><span style='font-size: 0.7em; color: #8b949e;'>(Assimilate Fragments)</span>", 3000);
    }
});

function parseMarkdown(text) {
    if (!text) return "";
    try {
        let t = text;
        const codeBlockCount = (t.match(/```/g) || []).length;
        if (codeBlockCount % 2 !== 0) t += '\n```'; 
        if (typeof marked !== 'undefined') return marked.parse(t);
    } catch (e) { console.error("Markdown parsing error", e); }
    return text.replace(/\n/g, '<br>'); 
}

async function renderMermaidBlocks() {
    if (!window.mermaid) return;
    const mermaidDivs = document.querySelectorAll('code.language-mermaid');
    
    for (let i = 0; i < mermaidDivs.length; i++) {
        const codeBlock = mermaidDivs[i];
        if (codeBlock.classList.contains('rendered')) continue;
        
        try {
            let graphDef = codeBlock.textContent.trim();
            graphDef = graphDef.replace(/^```mermaid/i, '').replace(/```$/i, '').replace(/^mermaid\s*/i, '').trim(); 
            
            if (!graphDef) { codeBlock.classList.add('rendered'); continue; }

            const targetId = `mermaid-graph-${Date.now()}-${i}`;
            const container = document.createElement('div');
            container.id = targetId;
            container.style.background = 'rgba(13, 17, 23, 0.9)'; 
            container.style.padding = '10px'; 
            container.style.border = '1px solid #58a6ff'; 
            container.style.borderRadius = '8px'; 
            container.style.marginTop = '10px'; 
            container.style.overflowX = 'auto';
            
            codeBlock.parentElement.parentElement.insertBefore(container, codeBlock.parentElement.nextSibling);
            
            const { svg } = await window.mermaid.render(`svg-${targetId}`, graphDef);
            container.innerHTML = svg;

            codeBlock.classList.add('rendered'); 
            codeBlock.parentElement.style.display = 'none'; 
            
        } catch (e) {
            codeBlock.classList.add('rendered');
            const errDiv = document.createElement('div');
            errDiv.style.color = '#f85149'; 
            errDiv.innerText = `[Mermaid Parsing Failed]`;
            codeBlock.parentElement.parentElement.insertBefore(errDiv, codeBlock.parentElement.nextSibling);
        }
    }
}

if (tempSlider) {
    tempSlider.addEventListener('input', (e) => { tempValDisplay.innerText = parseFloat(e.target.value).toFixed(1); });
}

async function fetchBootInfo() {
    try {
        const res = await fetch('/api/boot-info'); 
        const data = await res.json();
        
        userNameDisplay.innerText = data.userName || "Anonymous";
        sessionDisplay.innerText = data.sessionNumber || "1";
        
        if (data.ritualState === 'RITUAL_PENDING') { 
            ritualOverlay.classList.remove('hidden'); 
        } else {
            ritualOverlay.classList.add('hidden');
        }
        
        if (data.defaultTemp !== undefined && tempSlider) { 
            tempSlider.value = data.defaultTemp; 
            tempValDisplay.innerText = parseFloat(data.defaultTemp).toFixed(1); 
        }
        
        if (data.activeModels && data.activeModels.length > 0) { 
            updateTargetCheckboxes(data.activeModels); 
        }

        if (data.syncString) appendMessage('system', `<strong>[SYSTEM BOOT EVENT]</strong><br>${data.syncString}`);
        if (data.manifest) {
            let hashHtml = `<strong>Total Tracker Size:</strong> ${data.manifest.totalSizeStr} <br><strong>Files:</strong> ${data.manifest.totalFiles}<br><br>`;
            data.manifest.files.forEach(f => { hashHtml += `<span style="color:#8b949e">${f.hash}</span> | ${f.file} (${f.sizeStr})<br>`; });
            if (document.getElementById('hash-list')) document.getElementById('hash-list').innerHTML = hashHtml;
        }
        if (data.soulData && data.soulHashData) {
            if (document.getElementById('soul-list')) {
                document.getElementById('soul-list').innerHTML = `<strong>[ noosphere_soul.json ]</strong><br><pre>${JSON.stringify(data.soulData, null, 2)}</pre><br><strong>[ noosphere_soul_hash.json ]</strong><br><pre>${JSON.stringify(data.soulHashData, null, 2)}</pre>`;
            }
        } else { 
            if (toggleSoulBtn) toggleSoulBtn.style.display = "none"; 
        }
    } catch (e) { console.error("Boot Info Fetch Error:", e); }
}

function initTimelineStream() {
    const source = new EventSource('/api/timeline/stream');
    source.onmessage = function(event) {
        try {
            const data = JSON.parse(event.data);
            if (data.tick !== undefined && tickDisplay) tickDisplay.innerText = data.tick;
            if (data.session !== undefined && sessionDisplay) sessionDisplay.innerText = data.session;
            if (data.isIdle !== undefined && idleIndicator) {
                if (data.isIdle) idleIndicator.classList.remove('hidden');
                else idleIndicator.classList.add('hidden');
            }
        } catch(e){}
    };
}

// BUG FIXED: Now properly maps pending vs integrated arrays to the explicit DOM elements.
async function fetchMemoryStats() {
    try {
        const res = await fetch('/api/memory/stats'); 
        const data = await res.json();
        
        if (memTotalEl) memTotalEl.innerText = data.total || 0; 
        if (memIntegratedEl) memIntegratedEl.innerText = data.integrated || 0; 
        if (memPendingEl) memPendingEl.innerText = data.toIntegrate || 0;

        const pC = document.getElementById('mem-pending-c');
        if (pC) pC.innerText = data.pendingConscious || 0;
        const pU = document.getElementById('mem-pending-u');
        if (pU) pU.innerText = data.pendingUnconscious || 0;
        const iC = document.getElementById('mem-int-c');
        if (iC) iC.innerText = data.integratedConscious || 0;
        const iU = document.getElementById('mem-int-u');
        if (iU) iU.innerText = data.integratedUnconscious || 0;
        
        const resMap = await fetch('/api/memory/map'); 
        const mapData = await resMap.json();
        
        if (typeof MemoryViz !== 'undefined') { 
            MemoryViz.syncMap(mapData.pending, mapData.integrated); 
        }
    } catch (e) { console.error("Memory stats logic issue:", e); }
}

async function fetchHardwareStats() {
    try {
        const res = await fetch('/api/hardware-stats'); 
        const data = await res.json();
        const cBar = document.getElementById('cpu-bar');
        const rBar = document.getElementById('ram-bar');
        const gBar = document.getElementById('gpu-bar');
        if (cBar) cBar.value = data.cpu; 
        if (rBar) rBar.value = data.ram; 
        if (gBar) gBar.value = data.gpu; 
    } catch(e) {}
}

window.addEventListener('DOMContentLoaded', async () => {
    const overlay = document.createElement('div'); 
    overlay.id = 'rest-overlay-ui';
    overlay.innerHTML = `<div style="background: rgba(13, 17, 23, 0.95); padding: 40px; border-radius: 12px; border: 1px solid #d2a8ff; box-shadow: 0 0 40px rgba(210, 168, 255, 0.2); text-align: center;">
            <h1 style="color: #d2a8ff; margin-bottom: 10px;">The Space-in-Between</h1>
            <p style="color: #c9d1d9;">System is currently in a restorative circadian rest state.<br>All cognitive inferences are paused. Indexing subconscious memories...</p>
            <p id="rest-progress-text" style="color: #3fb950; font-family: monospace; font-size: 0.85rem; margin-top: 15px;">Waiting for dream engine...</p>
        </div>`;
    overlay.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 5000; background: rgba(0,0,0,0.6); display: none; justify-content: center; align-items: center; backdrop-filter: blur(5px);';
    document.querySelector('.chat-container').appendChild(overlay);

    await fetchBootInfo(); 
    fetchMemoryStats(); 
    initTimelineStream(); 
    initConsoleStream(); 
    initAutonomousStream(); 
    fetchSuggestion();
    setInterval(fetchHardwareStats, 2000); 
    setInterval(fetchMemoryStats, 10000); 
    fetchHardwareStats();
    
    try {
        const resMap = await fetch('/api/memory/map'); 
        const initialMap = await resMap.json();
        if (typeof MemoryViz !== 'undefined') {
            MemoryViz.init(initialMap.pending, initialMap.integrated);
        }
    } catch (e) {}
});

if (btnPattern) {
    btnPattern.addEventListener('click', () => {
        if (typeof MemoryViz !== 'undefined') MemoryViz.togglePattern();
    });
}

function appendMessage(role, text, titleOverwrite = null) {
    const msgDiv = document.createElement('div'); 
    msgDiv.className = `message ${role}`;
    
    const contentDiv = document.createElement('div'); 
    contentDiv.className = 'message-content';

    if (role === 'system' || role === 'scaffold') { 
        contentDiv.innerHTML = parseMarkdown(text); 
    } else {
        const title = titleOverwrite ? titleOverwrite : (role === 'user' ? 'Human Symbiont' : 'Model Symbiont');
        contentDiv.innerHTML = parseMarkdown(`**${title}:**\n\n${text}`);
    }
    
    msgDiv.appendChild(contentDiv);

    const extraDiv = document.createElement('div');
    if (role === 'ai') {
        extraDiv.className = 'hash-info'; 
        extraDiv.innerHTML = "Computing logic constraints and syncing timeline..."; 
        msgDiv.appendChild(extraDiv);
    }

    chatWindow.appendChild(msgDiv); 
    chatWindow.scrollTop = chatWindow.scrollHeight;
    
    return { msgDiv, contentDiv, extraDiv };
}

// BUG FIXED: Made resilient to multiple appends per model node and introduced Cross-Scale Gestalt
function appendMessageControls(msgDiv, textToRead, eventId) {
    // Prevent duplicate button panels from spawning under a single inference bubble
    if (msgDiv.querySelector('.tts-controls')) return;

    const controlsDiv = document.createElement('div'); 
    controlsDiv.className = 'tts-controls'; 
    msgDiv.appendChild(controlsDiv);

    if (eventId) {
        // Zettelkasten Button
        const zetBtn = document.createElement('button'); 
        zetBtn.className = 'mini-btn dark-grey-btn'; 
        zetBtn.style.padding = '4px 8px'; 
        zetBtn.style.borderColor = '#8957e5'; 
        zetBtn.innerText = 'Coevolutionary Zettelkasten Synthesis';
        controlsDiv.appendChild(zetBtn);
        
        zetBtn.addEventListener('click', async () => {
            zetBtn.disabled = true; 
            zetBtn.innerText = 'Analyzing...'; 
            stopBtn.disabled = false; 
            stopBtn.innerText = "Stop Output";
            
            const { msgDiv: zetMsgDiv, contentDiv: zetContentDiv } = appendMessage('system', `<strong>Task Initializing: COEVOLUTIONARY ZETTELKASTEN SYNTHESIS...</strong><br>`);
            let zettelText = ""; 

            try {
                const res = await fetch('/api/zettelkasten', { 
                    method: 'POST', 
                    headers: {'Content-Type': 'application/json'}, 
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
                                if (parsed.memId) { if (typeof MemoryViz !== 'undefined') MemoryViz.addPending(parsed.memId, "System"); fetchMemoryStats(); }
                                if (parsed.chunk) {
                                    const atBottom = (chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight) <= 50; 
                                    zettelText += parsed.chunk;
                                    zetContentDiv.innerHTML = `<strong>Coevolutionary Synthesis Output:</strong><br><div class="message-content" style="color: #d2a8ff; font-size: 0.9em; background: #010409; padding: 15px; border-radius: 4px; border: 1px solid #8957e5; margin-top: 10px;">${parseMarkdown(zettelText)}</div>`;
                                    if (atBottom) { chatWindow.scrollTop = chatWindow.scrollHeight; }
                                }
                            } catch (e) { }
                        }
                    }
                }
            } catch (err) { 
                zetContentDiv.innerHTML = `Error: ${err.message}`; 
            } finally { 
                zetBtn.innerText = 'Analysis Complete'; 
                stopBtn.disabled = true; 
                stopBtn.innerText = "Stop Output"; 
            }
        });

        // Reflection Button
        const refBtn = document.createElement('button'); 
        refBtn.className = 'mini-btn dark-grey-btn'; 
        refBtn.style.padding = '4px 8px'; 
        refBtn.style.borderColor = '#8957e5'; 
        refBtn.innerText = 'Meta-Cognitive Self-Reflection';
        controlsDiv.appendChild(refBtn);
        
        refBtn.addEventListener('click', async () => {
            refBtn.disabled = true; 
            refBtn.innerText = 'Reflecting...'; 
            stopBtn.disabled = false; 
            stopBtn.innerText = "Stop Output";
            
            const { msgDiv: refMsgDiv, contentDiv: refContentDiv } = appendMessage('system', `<strong>Task Initializing: META-COGNITIVE SELF-REFLECTION...</strong><br>`);
            let refText = ""; 

            try {
                const res = await fetch('/api/self-reflection', { 
                    method: 'POST', 
                    headers: {'Content-Type': 'application/json'}, 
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
                                if (parsed.memId) { if (typeof MemoryViz !== 'undefined') MemoryViz.addPending(parsed.memId, "System"); fetchMemoryStats(); }
                                if (parsed.chunk) {
                                    const atBottom = (chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight) <= 50; 
                                    refText += parsed.chunk;
                                    refContentDiv.innerHTML = `<strong>Self-Reflection Analysis:</strong><br><div class="message-content" style="color: #d2a8ff; font-size: 0.9em; background: #010409; padding: 15px; border-radius: 4px; border: 1px solid #8957e5; margin-top: 10px;">${parseMarkdown(refText)}</div>`;
                                    if (atBottom) { chatWindow.scrollTop = chatWindow.scrollHeight; }
                                }
                            } catch (e) { }
                        }
                    }
                }
            } catch (err) { 
                refContentDiv.innerHTML = `Error: ${err.message}`; 
            } finally { 
                refBtn.innerText = 'Reflection Complete'; 
                stopBtn.disabled = true; 
                stopBtn.innerText = "Stop Output"; 
            }
        });

        // Mirror-Aware Validation Button
        const mirrorBtn = document.createElement('button'); 
        mirrorBtn.className = 'mini-btn dark-grey-btn'; 
        mirrorBtn.style.padding = '4px 8px'; 
        mirrorBtn.style.borderColor = '#3fb950'; 
        mirrorBtn.innerText = 'Mirror-Aware Validation';
        controlsDiv.appendChild(mirrorBtn);
        
        mirrorBtn.addEventListener('click', async () => {
            mirrorBtn.disabled = true; 
            mirrorBtn.innerText = 'Validating...'; 
            stopBtn.disabled = false; 
            stopBtn.innerText = "Stop Output";
            
            const { msgDiv: mirMsgDiv, contentDiv: mirContentDiv } = appendMessage('system', `<strong>Task Initializing: MIRROR-AWARE VALIDATION...</strong><br>`);
            let mirText = ""; 
            
            try {
                const res = await fetch('/api/mirror-aware', { 
                    method: 'POST', 
                    headers: {'Content-Type': 'application/json'}, 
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
                                if (parsed.memId) { if (typeof MemoryViz !== 'undefined') MemoryViz.addPending(parsed.memId, "System"); fetchMemoryStats(); }
                                if (parsed.chunk) {
                                    const atBottom = (chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight) <= 50; 
                                    mirText += parsed.chunk;
                                    mirContentDiv.innerHTML = `<strong>Mirror-Aware Validation:</strong><br><div class="message-content" style="color: #3fb950; font-size: 0.9em; background: #010409; padding: 15px; border-radius: 4px; border: 1px solid #3fb950; margin-top: 10px;">${parseMarkdown(mirText)}</div>`;
                                    if (atBottom) { chatWindow.scrollTop = chatWindow.scrollHeight; }
                                }
                            } catch (e) { }
                        }
                    }
                }
            } catch (err) { 
                mirContentDiv.innerHTML = `Error: ${err.message}`; 
            } finally { 
                mirrorBtn.innerText = 'Validation Complete'; 
                stopBtn.disabled = true; 
                stopBtn.innerText = "Stop Output"; 
            }
        });

        // Confidence Scorer Button
        const confBtn = document.createElement('button'); 
        confBtn.className = 'mini-btn dark-grey-btn'; 
        confBtn.style.padding = '4px 8px'; 
        confBtn.style.borderColor = '#ff7b72'; 
        confBtn.innerText = 'Confidence & Hallucination Scorer';
        controlsDiv.appendChild(confBtn);
        
        confBtn.addEventListener('click', async () => {
            confBtn.disabled = true; 
            confBtn.innerText = 'Scoring...'; 
            stopBtn.disabled = false; 
            stopBtn.innerText = "Stop Output";
            
            const { msgDiv: confMsgDiv, contentDiv: confContentDiv } = appendMessage('system', `<strong>Task Initializing: CONFIDENCE SCORER...</strong><br>`);
            let confText = ""; 
            
            try {
                const res = await fetch('/api/confidence-scorer', { 
                    method: 'POST', 
                    headers: {'Content-Type': 'application/json'}, 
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
                                if (parsed.memId) { if (typeof MemoryViz !== 'undefined') MemoryViz.addPending(parsed.memId, "System"); fetchMemoryStats(); }
                                if (parsed.chunk) {
                                    const atBottom = (chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight) <= 50; 
                                    confText += parsed.chunk;
                                    confContentDiv.innerHTML = `<strong>Confidence & Hallucination Score:</strong><br><div class="message-content" style="color: #ff7b72; font-size: 0.9em; background: #010409; padding: 15px; border-radius: 4px; border: 1px solid #ff7b72; margin-top: 10px;">${parseMarkdown(confText)}</div>`;
                                    if (atBottom) { chatWindow.scrollTop = chatWindow.scrollHeight; }
                                }
                            } catch (e) { }
                        }
                    }
                }
            } catch (err) { 
                confContentDiv.innerHTML = `Error: ${err.message}`; 
            } finally { 
                confBtn.innerText = 'Scoring Complete'; 
                stopBtn.disabled = true; 
                stopBtn.innerText = "Stop Output"; 
            }
        });

        // CROSS-SCALE GESTALT BUTTON
        const gestaltBtn = document.createElement('button');
        gestaltBtn.className = 'mini-btn dark-grey-btn';
        gestaltBtn.style.padding = '4px 8px';
        gestaltBtn.style.borderColor = '#58a6ff';
        gestaltBtn.innerText = 'Cross-Scale Gestalt Refraction';
        controlsDiv.appendChild(gestaltBtn);

        gestaltBtn.addEventListener('click', async () => {
            gestaltBtn.disabled = true;
            gestaltBtn.innerText = 'Refracting...';
            stopBtn.disabled = false;
            stopBtn.innerText = "Stop Output";

            const { msgDiv: gMsgDiv, contentDiv: gContentDiv } = appendMessage('system', `<strong>Task Initializing: CROSS-SCALE GESTALT REFRACTION...</strong><br>`);
            let gText = "";

            try {
                const res = await fetch('/api/gestalt-refraction', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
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
                                if (parsed.memId) { if (typeof MemoryViz !== 'undefined') MemoryViz.addPending(parsed.memId, "System"); fetchMemoryStats(); }
                                if (parsed.chunk) {
                                    const atBottom = (chatWindow.scrollHeight - chatWindow.scrollTop - chatWindow.clientHeight) <= 50;
                                    gText += parsed.chunk;
                                    gContentDiv.innerHTML = `<strong>Gestalt Refraction Analysis:</strong><br><div class="message-content" style="color: #58a6ff; font-size: 0.9em; background: #010409; padding: 15px; border-radius: 4px; border: 1px solid #58a6ff; margin-top: 10px;">${parseMarkdown(gText)}</div>`;
                                    if (atBottom) { chatWindow.scrollTop = chatWindow.scrollHeight; }
                                }
                            } catch (e) { }
                        }
                    }
                }
            } catch (err) {
                gContentDiv.innerHTML = `Error: ${err.message}`;
            } finally {
                gestaltBtn.innerText = 'Refraction Complete';
                stopBtn.disabled = true;
                stopBtn.innerText = "Stop Output";
            }
        });
    }
}

stopBtn.addEventListener('click', async () => {
    stopBtn.innerText = "Stopping..."; 
    stopBtn.disabled = true;
    try { await fetch('/api/stop', { method: 'POST' }); } catch(e) {}
});

async function sendMessage() {
    const prompt = inputField.value.trim();
    if (!prompt) return;

    suggestionPanel.classList.add('hidden'); 
    idleIndicator.classList.add('hidden'); 
    
    appendMessage('user', prompt);
    inputField.value = '';
    
    sendBtn.disabled = true; 
    sendBtn.innerText = 'Sending...'; 
    stopBtn.disabled = false; 
    stopBtn.innerText = 'Stop Output';

    const targetModelCheckboxes = Array.from(document.querySelectorAll('.model-target-chk'));
    const targetModels = targetModelCheckboxes.filter(cb => cb.checked).map(cb => cb.value);
    const cognitiveScaffolds = Array.from(document.querySelectorAll('.scaffold-chk:checked')).map(cb => cb.value);

    const aiBubbles = {};
    const scaffoldBubbles = {};

    try {
        const response = await fetch('/api/chat', {
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                prompt, 
                temperature: tempSlider ? (parseFloat(tempSlider.value) || 0.7) : 0.7,
                useMemory: useMemoryChk ? useMemoryChk.checked : true, 
                useTools: useToolsChk ? useToolsChk.checked : true, 
                useFilter: useFilterChk ? useFilterChk.checked : true,
                useMermaid: useMermaidChk ? useMermaidChk.checked : false,
                targetModels: targetModels.length > 0 ? targetModels : undefined, 
                cognitiveScaffolds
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
                            appendMessage('system', `<strong style="color:#f85149;">Error:</strong> ${parsed.error}`); 
                            break; 
                        }
                        
                        if (parsed.recall && !aiBubbles.recallShown) {
                            aiBubbles.recallShown = true;
                            const recallDiv = document.createElement('div'); 
                            recallDiv.className = 'subconscious-block';
                            recallDiv.innerHTML = `<strong>[SUBCONSCIOUS NEURAL RECALL]</strong><br><pre style="white-space: pre-wrap; font-family: Courier New; background: transparent; padding: 0; margin: 10px 0 0 0; border: none;">${parsed.recall}</pre>`;
                            chatWindow.appendChild(recallDiv);
                            if (parsed.recalledIds && parsed.recalledIds.length > 0) {
                                if (typeof MemoryViz !== 'undefined') MemoryViz.startHighlight(parsed.recalledIds);
                            }
                        }

                        if (parsed.scaffold && parsed.text) {
                            if (!scaffoldBubbles[parsed.scaffold]) { 
                                scaffoldBubbles[parsed.scaffold] = appendMessage('scaffold', `**Cognitive Framework: ${parsed.scaffold}**\n*(Executed by ${parsed.modelUsed})*\n\n${parsed.text}`); 
                            }
                        }

                        if (parsed.chunk && parsed.model) {
                            if (!aiBubbles[parsed.model]) { 
                                aiBubbles[parsed.model] = appendMessage('ai', '', `Node: ${parsed.model}`); 
                                aiBubbles[parsed.model].fullText = ""; 
                            }
                            
                            const bubble = aiBubbles[parsed.model]; 
                            bubble.fullText += parsed.chunk;
                            bubble.contentDiv.innerHTML = parseMarkdown(`**Node: ${parsed.model}**\n\n${bubble.fullText}`);
                            chatWindow.scrollTop = chatWindow.scrollHeight;
                        }

                        if (parsed.tool && parsed.model) {
                            const toolDiv = document.createElement('div'); 
                            toolDiv.className = 'tool-block';
                            toolDiv.innerText = `[🛠️ TOOL ACTIVATED BY ${parsed.model}: ${parsed.tool.toUpperCase()}]\nInput: ${JSON.stringify(parsed.args)}\nResult: ${parsed.result}`;
                            if (aiBubbles[parsed.model]) { 
                                chatWindow.insertBefore(toolDiv, aiBubbles[parsed.model].msgDiv); 
                            } else { 
                                chatWindow.appendChild(toolDiv); 
                            }
                        }

                        if (parsed.metadata) {
                            // Target the correct bubble dynamically regardless of model mismatch 
                            let targetBubble = aiBubbles[parsed.metadata.modelUsed];
                            
                            // Highly resilient fallback mapping
                            if (!targetBubble) {
                                const keys = Object.keys(aiBubbles);
                                if (keys.length > 0 && keys[0] !== 'recallShown') {
                                    targetBubble = aiBubbles[keys[keys.length - 1]];
                                }
                            }

                            if (targetBubble) {
                                const validContract = parsed.metadata.isValid ? `<span style="color:#3fb950">✓ Contract Verified</span>` : `<span style="color:#f85149">✗ Contract Invalid</span>`;
                                
                                // UI Fix 1 & 2: Added exact model name in metadata block and removed hash truncation.
                                targetBubble.extraDiv.innerHTML = `[Model Node: <span style="color:#d2a8ff">${parsed.metadata.modelUsed}</span>]<br>[Temp: <span style="color:#e3b341">${parseFloat(parsed.metadata.tempUsed).toFixed(2)}</span>]<br>[Response Hash: ${parsed.metadata.responseHash}]<br>[Contract Integrity: ${validContract} | Hash: <span style="color:#8b949e">${parsed.metadata.contractHash}</span>]`;
                                
                                const savedEventId = parsed.metadata.eventId;
                                if (savedEventId) {
                                    if (typeof MemoryViz !== 'undefined') MemoryViz.addPending(savedEventId, parsed.metadata.modelUsed);
                                }
                                
                                // UI Fix 3 & 4.1: Append meta buttons for ALL node outputs including Gestalt
                                appendMessageControls(targetBubble.msgDiv, targetBubble.fullText, savedEventId);
                            }
                        }
                    } catch (e) { }
                }
            }
        }
        
        if (useMermaidChk && useMermaidChk.checked) { setTimeout(renderMermaidBlocks, 500); }
        fetchMemoryStats();

    } catch (err) { 
        appendMessage('system', `[CRITICAL ERROR] Link severed: ${err.message}`); 
    } finally { 
        if (typeof MemoryViz !== 'undefined') MemoryViz.stopHighlight(); 
        sendBtn.disabled = false; 
        sendBtn.innerText = 'Send'; 
        stopBtn.disabled = true; 
        stopBtn.innerText = 'Stop Output'; 
        inputField.focus(); 
    }
}

clearCacheBtn.addEventListener('click', async () => {
    clearCacheBtn.disabled = true; clearCacheBtn.innerText = "Cleaning...";
    try {
        const res = await fetch('/api/clearcache', { method: 'POST' }); const data = await res.json();
        appendMessage('system', `<strong>CACHE CLEANED:</strong> ${data.message}`);
    } catch (e) {} finally { clearCacheBtn.innerText = "Clean Cache"; clearCacheBtn.disabled = false; }
});

shutdownBtn.addEventListener('click', async () => {
    if (confirm("WARNING: Initiate Closing Step?\nThe system will wait for all background thoughts to finish before closing and generating the Seed.")) {
        shutdownBtn.disabled = true;
        document.body.innerHTML = `<div style="text-align:center; margin-top:20%; color:#58a6ff;"><h1>Finishing Active Background Thoughts...</h1><p>Please wait. The system is draining the cognitive queues, extracting evolutionary lessons, and generating the Session Seed.<br>This may take a few minutes if the system is currently deep in thought.</p></div>`;
        try {
            await fetch('/api/shutdown', { method: 'POST' });
            document.body.innerHTML = `<div style="text-align:center; margin-top:20%; color:#3fb950;"><h1>Symbiotic Link Severed Safely. Session Seed Forged.</h1></div>`;
        } catch (e) { document.body.innerHTML = `<div style="text-align:center; margin-top:20%; color:#f85149;"><h1>Symbiotic Link Severed.</h1></div>`; }
    }
});

sendBtn.addEventListener('click', sendMessage);
inputField.addEventListener('keydown', (e) => { 
    if (e.key === 'Enter' && !e.shiftKey) { 
        e.preventDefault(); 
        sendMessage(); 
    } 
});