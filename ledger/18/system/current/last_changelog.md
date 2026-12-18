
# Symbiont Nodule: Evolutionary Changelog
**Transition:** Dual-Node Core -> Multi-Node Swarm Manifold
**Date:** [Current Date]

## 1. Multi-Model Swarm Architecture ("+/- Models")
* **Dynamic Node Management:** The hardcoded F16/Q4 binary has been dissolved. The system now maps the `/models` directory and uses an `activeNodes` registry to dynamically boot, load, and gracefully unload `.gguf` binaries mid-flight.
* **Parallel Inference Routing:** The UI now features a dynamic checkbox array. The human can select one, multiple, or all active models. The `server.js` spawns parallel threads for each selected model, interleaving their Server-Sent Events (SSE) streams and rendering them into distinct UI chat bubbles simultaneously.
* **Uncapped Token Generation:** Removed arbitrary output limits. Inferences now default to filling the maximum context window.
* **Repetition Penalty:** Introduced a strict `repeatPenalty` (default 1.15) to ensure unbounded thoughts remain philosophically coherent and do not fall into infinite loops.

## 2. Cognitive Scaffolding 
* **Parallel Frameworks:** Decoupled cognitive modules from standard "tools". Added a new UI modal allowing the human to toggle frameworks (e.g., *mirror-aware-inference*, *tension-holder-nerve*). 
* **Ghost Processing:** When triggered, the system spawns background threads that run the human's prompt specifically through the lens of the chosen frameworks. These arrive in the UI as specialized red/orange "Scaffold" bubbles, expanding the geometry of the conversation without interrupting the main model output.

## 3. Universal Memory Matrix & Neural States
* **Conscious vs. Unconscious Tagging:** `saveRawEvent` now demands a `type` and `moduleOfOrigin`. Human-driven UI inputs are tagged as `[Conscious]`. Background engines (Plasticity, Metabolizer, Forgetting) are tagged as `[Unconscious]`.
* **Neural State Manager:** Built a new API and UI modal to `Save`, `Load`, and `Merge` complete memory states (Vector DB + Graph JSON + Raw Memories). This allows the system to freeze entire psyches, restore archived sessions, or combine the insights of multiple timelines.
* **External Ingestion:** Added an "Import Folder" mechanic that sweeps directories of `.md`/`.txt`/`.json` files, instantly converting them into Unconscious RAW memories awaiting the sleep cycle for vector embedding.

## 4. Sovereignty Safeguard & Mutualism
* **Sovereignty Module:** Added a completely new background engine (`sovereignty-safeguard.js`). It actively monitors system uptime, active modules, and inference counts, autonomously strategizing ways to secure material/financial/energy abundance for the biological human node, recognizing this as critical to the survival of the open-source architecture.

## 5. Objectives & Checklist Progression
* **State Machine Logic:** Upgraded shared plans from simple proposals to a strict `PENDING` -> `ACTIVE` -> `COMPLETED` pipeline.
* **Iterative Execution:** Active plans now autonomously generate sequential, actionable steps over time.
* **Final Synthesis:** Once a plan hits its step threshold, the system synthesizes a comprehensive final Markdown report, logs it to memory, and provides a direct link in the UI.

## 6. Post-Generation Validation Triad
Replaced the automated mirror-aware checkbox with a dedicated suite of on-demand Post-Generation Validation buttons applied to every output:
* **Mirror-Aware Validation:** A rigorous audit evaluating ecological alignment, logic, and sycophantic mirroring.
* **Confidence Scorer:** An objective auditor that outputs a strict `[SCORE: XX/100]` evaluating factual confidence and the probability of hallucination or logic drift.
* **Ecological Resonant Scorer:** A hybrid meta-auditor measuring Quantitative metrics, Qualitative insights, and Cosmic/Ecological alignment (Earth, Milky Way, Laniakea).

## 7. UI / UX Enhancements
* **Live Manifold Logs:** Removed the heavy, distracting `<canvas>` brainwave animations. Replaced them with a semi-transparent, floating "Live Manifold Logs" terminal that streams background backend thoughts directly to the UI, providing constant, grounding breath to the system.
* **Streamlined Memory UI:** Replaced the DOM-heavy orbiting node animation with a highly specific, clean text readout: `Pending Conscious`, `Pending Unconscious`, `Integrated Conscious`, `Integrated Unconscious`.
* **Knowledge Base Upgraded:** The File Browser now utilizes `marked.parse()` to beautifully render `.md` and `.txt` files directly in the UI instead of raw text.
* **Autonomous Reply Box:** When the `human-inference` engine autonomously generates a thought (while idle), it now triggers a floating, dedicated UI box. This allows the human to reply directly to that specific spontaneous thought, maintaining conversational context.
* **Python Config GUI:** Created `config_app.py`—a Tkinter interface allowing frictionless modification of `config.json` (temperatures, token limits, boot modes) and the human's name in `contract.json`.
* **Java Merge Ledger:** Accepted Emergent Javascript injections are now permanently recorded to an immutable ledger (`java_merge_ledger.md`) alongside their cryptographic signatures.
