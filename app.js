import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  onSnapshot,
  runTransaction,
  getDocs,
  setDoc
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC5W9NfC_OP0QIumoBNmCP8zuV3HTzSFXU",
  authDomain: "amigo-secreto-2026-e4a90.firebaseapp.com",
  projectId: "amigo-secreto-2026-e4a90",
  storageBucket: "amigo-secreto-2026-e4a90.firebasestorage.app",
  messagingSenderId: "722141425813",
  appId: "1:722141425813:web:f4f3fe657dcdc81c6c2b9c",
  measurementId: "G-F697EFP8VM"
};

const FAMILY_NAMES = [
  "Adriana",
  "Anthony",
  "María José",
  "Jesús Miguel",
  "Azael",
  "Isabel",
  "Santiago",
  "Danna",
  "David Mamian",
  "Claudia",
  "Leo",
  "Daniel",
  "Camila",
  "Patricia",
  "Edwar",
  "Marleny",
  "Nelly",
  "Esteban",
  "Juan David"
];

const LOCAL_KEY = "amigo_secreto_mamian_2026";
const ITEM_HEIGHT = 64;
const COLLECTION_NAME = "participantes";

// Cambia a true solo si necesitas inicializar la colección desde cero en un proyecto vacío.
const ALLOW_SEED_IF_EMPTY = false;

const isFirebaseConfigured =
  firebaseConfig.apiKey &&
  firebaseConfig.apiKey !== "TU_API_KEY" &&
  firebaseConfig.projectId !== "TU_PROJECT_ID";

let db = null;
let participants = [];
let selectedUser = null;
let pendingUser = null;
let isSpinning = false;
let isHidden = false;
let soundEnabled = true;
let audioCtx = null;

const el = {
  connectionBadge: document.getElementById("connectionBadge"),
  soundToggle: document.getElementById("soundToggle"),
  soundIconOn: document.getElementById("soundIconOn"),
  soundIconOff: document.getElementById("soundIconOff"),
  progressText: document.getElementById("progressText"),
  progressPercent: document.getElementById("progressPercent"),
  progressFill: document.getElementById("progressFill"),
  selectorView: document.getElementById("selectorView"),
  namesGrid: document.getElementById("namesGrid"),
  gameView: document.getElementById("gameView"),
  backBtn: document.getElementById("backBtn"),
  playerChip: document.getElementById("playerChip"),
  slotReel: document.getElementById("slotReel"),
  resultPanel: document.getElementById("resultPanel"),
  resultName: document.getElementById("resultName"),
  toggleRevealBtn: document.getElementById("toggleRevealBtn"),
  spinBtn: document.getElementById("spinBtn"),
  gameHint: document.getElementById("gameHint"),
  confirmModal: document.getElementById("confirmModal"),
  modalCancel: document.getElementById("modalCancel"),
  modalConfirm: document.getElementById("modalConfirm")
};

function slugify(name) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function getAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  return audioCtx;
}

function playTick() {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(520, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(240, ctx.currentTime + 0.035);
  gain.gain.setValueAtTime(0.05, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.045);
}

function playWin() {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const start = ctx.currentTime + i * 0.08;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.08, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.45);
  });
}

function loadLocalData() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === FAMILY_NAMES.length) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Error leyendo almacenamiento local:", e);
  }
  const initial = FAMILY_NAMES.map((nombre) => ({
    id: slugify(nombre),
    nombre,
    yaJugo: false,
    asignadoA: null,
    fueAsignado: false
  }));
  localStorage.setItem(LOCAL_KEY, JSON.stringify(initial));
  return initial;
}

function saveLocalData(data) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
}

async function initData() {
  if (isFirebaseConfigured) {
    try {
      const app = initializeApp(firebaseConfig);
      db = getFirestore(app);
      el.connectionBadge.textContent = "Conectado en vivo";
      el.connectionBadge.classList.add("live");

      const colRef = collection(db, COLLECTION_NAME);
      const snapshot = await getDocs(colRef);
      if (snapshot.empty && ALLOW_SEED_IF_EMPTY) {
        await Promise.all(
          FAMILY_NAMES.map((nombre) =>
            setDoc(doc(db, COLLECTION_NAME, slugify(nombre)), {
              nombre,
              yaJugo: false,
              asignadoA: null,
              fueAsignado: false
            })
          )
        );
      }

      onSnapshot(
        colRef,
        (snap) => {
          participants = snap.docs
            .map((d) => ({ ...d.data(), id: d.id }))
            .sort((a, b) =>
              String(a?.nombre ?? "").localeCompare(String(b?.nombre ?? ""), "es", {
                sensitivity: "base"
              })
            );
          renderProgress();
          renderNamesGrid();
          if (selectedUser) {
            const fresh = participants.find((p) => p.id === selectedUser.id);
            if (fresh) selectedUser = fresh;
          }
        },
        (err) => {
          console.error("Error en listener de Firestore:", err);
          el.connectionBadge.textContent = "Error de sincronización";
          el.connectionBadge.classList.remove("live");
        }
      );
      return;
    } catch (err) {
      console.error("Error conectando con Firebase, usando modo local:", err);
      db = null;
    }
  }

  el.connectionBadge.textContent = "Vista previa local";
  el.connectionBadge.classList.remove("live");
  participants = loadLocalData();
  renderProgress();
  renderNamesGrid();
}

function renderProgress() {
  const total = participants.length || FAMILY_NAMES.length;
  const done = participants.filter((p) => p.yaJugo).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  el.progressText.textContent = `${done} / ${total} ya tienen su amigo secreto`;
  el.progressPercent.textContent = `${pct}%`;
  el.progressFill.style.width = `${pct}%`;
}

function renderNamesGrid() {
  el.namesGrid.innerHTML = "";
  participants.forEach((person) => {
    const isPlayed = Boolean(person.yaJugo || person.asignadoA);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `name-card${isPlayed ? " played" : ""}`;
    btn.disabled = isPlayed;
    btn.innerHTML = `
      <span class="label">${person.nombre}</span>
      <span class="status">${isPlayed ? "Ya jugó" : "Disponible"}</span>
    `;
    if (!isPlayed) {
      btn.addEventListener("click", () => handleSelectPerson(person));
    }
    el.namesGrid.appendChild(btn);
  });
}

function handleSelectPerson(person) {
  if (person.yaJugo || person.asignadoA) {
    return;
  }
  openGameView(person, false);
}

function openGameView(person, showExistingResult) {
  if (showExistingResult && (person.yaJugo || person.asignadoA)) {
    return;
  }
  selectedUser = person;
  isHidden = false;
  el.playerChip.textContent = person.nombre;
  el.selectorView.classList.add("hidden");
  el.gameView.classList.remove("hidden");
  el.resultName.classList.remove("blurred");
  el.toggleRevealBtn.textContent = "Ocultar nombre";

  el.slotReel.style.transform = "translateY(0px)";
  el.slotReel.innerHTML = `<div class="slot-item placeholder">¿Quién te tocará?</div>`;
  el.resultPanel.classList.add("hidden");
  el.spinBtn.disabled = false;
  el.spinBtn.textContent = "Girar tragamonedas";
  el.gameHint.textContent = "Toca el botón para descubrir tu amigo secreto en tiempo real.";
}

function pickCandidate(playerId, list) {
  const candidates = list.filter((p) => p.id !== playerId && !p.fueAsignado);
  if (candidates.length === 0) return null;

  const remainingPlayers = list.filter((p) => !p.yaJugo && p.id !== playerId);
  if (remainingPlayers.length === 1) {
    const lastPlayer = remainingPlayers[0];
    const lastPlayerWouldBeStuck = candidates.some((c) => c.id === lastPlayer.id);
    if (lastPlayerWouldBeStuck && candidates.length > 1) {
      return candidates.find((c) => c.id === lastPlayer.id);
    }
  }

  const randomIndex = Math.floor(Math.random() * candidates.length);
  return candidates[randomIndex];
}

async function assignSecretFriend(player) {
  if (db) {
    const colRef = collection(db, COLLECTION_NAME);
    const allDocsSnap = await getDocs(colRef);
    const liveList = allDocsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    return runTransaction(db, async (tx) => {
      const playerRef = doc(db, COLLECTION_NAME, player.id);
      const playerSnap = await tx.get(playerRef);

      if (!playerSnap.exists()) {
        throw new Error("El participante no existe en la base de datos.");
      }

      const currentData = playerSnap.data();
      if (currentData.yaJugo || currentData.asignadoA) {
        throw new Error("Este participante ya realizó su sorteo.");
      }

      const availableCandidates = pickCandidate(player.id, liveList);
      if (!availableCandidates) {
        throw new Error("No quedan nombres disponibles para sortear.");
      }

      // Mezcla candidatos dentro de la transacción para reintentar si alguno ya fue tomado
      const shuffled = liveList
        .filter((p) => p.id !== player.id && !p.fueAsignado)
        .sort(() => Math.random() - 0.5);

      let chosen = null;
      for (const candidate of shuffled) {
        const candidateRef = doc(db, COLLECTION_NAME, candidate.id);
        const candidateSnap = await tx.get(candidateRef);
        if (candidateSnap.exists() && !candidateSnap.data().fueAsignado) {
          chosen = { id: candidate.id, nombre: candidateSnap.data().nombre || candidate.nombre };
          tx.update(candidateRef, { fueAsignado: true });
          break;
        }
      }

      if (!chosen) {
        throw new Error("No quedan nombres disponibles para sortear.");
      }

      tx.update(playerRef, {
        yaJugo: true,
        asignadoA: chosen.nombre
      });

      return chosen.nombre;
    });
  }

  const localList = loadLocalData();
  const me = localList.find((p) => p.id === player.id);
  if (!me) throw new Error("Participante no encontrado.");
  if (me.yaJugo || me.asignadoA) throw new Error("Este participante ya jugó.");

  const chosen = pickCandidate(player.id, localList);
  if (!chosen) throw new Error("No quedan nombres disponibles para sortear.");

  me.yaJugo = true;
  me.asignadoA = chosen.nombre;
  chosen.fueAsignado = true;
  saveLocalData(localList);
  participants = localList;
  renderProgress();
  renderNamesGrid();
  return chosen.nombre;
}

function animateReel(targetName) {
  return new Promise((resolve) => {
    const names = participants.map((p) => p.nombre);
    const sequence = [];
    const totalItems = 34;

    for (let i = 0; i < totalItems; i++) {
      sequence.push(names[Math.floor(Math.random() * names.length)]);
    }
    sequence.push(targetName);
    sequence.push(names[Math.floor(Math.random() * names.length)]);

    el.slotReel.innerHTML = sequence
      .map((name) => `<div class="slot-item">${name}</div>`)
      .join("");

    const targetIndex = totalItems;
    const maxOffset = (targetIndex - 1) * ITEM_HEIGHT;
    const duration = 3600;
    const startTime = performance.now();
    let lastTickIndex = -1;

    function frame(now) {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - t, 4);
      const currentOffset = eased * maxOffset;
      el.slotReel.style.transform = `translateY(-${currentOffset}px)`;

      const currentIndex = Math.floor(currentOffset / ITEM_HEIGHT);
      if (currentIndex !== lastTickIndex && t < 1) {
        lastTickIndex = currentIndex;
        playTick();
      }

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        playWin();
        resolve();
      }
    }

    requestAnimationFrame(frame);
  });
}

async function handleSpin() {
  if (isSpinning || !selectedUser) return;
  isSpinning = true;
  el.spinBtn.disabled = true;
  el.backBtn.disabled = true;
  el.resultPanel.classList.add("hidden");
  el.gameHint.textContent = "Mezclando nombres...";

  try {
    const winnerName = await assignSecretFriend(selectedUser);
    await animateReel(winnerName);
    selectedUser = {
      ...selectedUser,
      yaJugo: true,
      asignadoA: winnerName
    };
    el.resultName.textContent = winnerName;
    el.resultPanel.classList.remove("hidden");
    el.spinBtn.textContent = "Sorteo completado";
    el.gameHint.textContent = "Guarda el secreto. Ya puedes cerrar esta página.";
  } catch (err) {
    el.gameHint.textContent = err.message || "Ocurrió un error al sortear.";
    el.spinBtn.disabled = false;
  } finally {
    isSpinning = false;
    el.backBtn.disabled = false;
  }
}

el.soundToggle.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  el.soundIconOn.classList.toggle("hidden", !soundEnabled);
  el.soundIconOff.classList.toggle("hidden", soundEnabled);
});

el.backBtn.addEventListener("click", () => {
  if (isSpinning) return;
  selectedUser = null;
  el.gameView.classList.add("hidden");
  el.selectorView.classList.remove("hidden");
});

el.spinBtn.addEventListener("click", handleSpin);

el.toggleRevealBtn.addEventListener("click", () => {
  isHidden = !isHidden;
  el.resultName.classList.toggle("blurred", isHidden);
  el.toggleRevealBtn.textContent = isHidden ? "Mostrar nombre" : "Ocultar nombre";
});

el.modalCancel.addEventListener("click", () => {
  pendingUser = null;
  el.confirmModal.classList.add("hidden");
});

el.modalConfirm.addEventListener("click", () => {
  pendingUser = null;
  el.confirmModal.classList.add("hidden");
});

initData();