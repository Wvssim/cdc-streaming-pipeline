import { AuditEntry } from '../models/audit.model';
import { DocumentDto, IntegrityEntry, OcrEntry } from '../models/document.model';
import { NotificationEntry } from '../models/notification.model';
import { SiemAlert } from '../models/siem-alert.model';

/**
 * Magasin en mémoire pour le mode démo.
 *
 * Simule, côté navigateur, ce que le pipeline réel (PostgreSQL + Debezium + Kafka +
 * microservices Spring Boot) produirait : un document déposé avance par étapes
 * (uploadé -> audité -> OCR -> haché sur la "blockchain" -> notifié), avec quelques
 * alertes SIEM occasionnelles. Un `setInterval` fait avancer ce pipeline toutes les
 * quelques secondes pour que la démo ne paraisse pas statique.
 */

type Stage = 0 | 1 | 2 | 3 | 4;
// 0 = uploadé (+ audit CREATION immédiat), 1 = OCR fait, 2 = haché (intégrité), 3 = notifié, 4 = terminé

const FILE_POOL: Array<{ name: string; type: string }> = [
  { name: 'contrat-fournisseur.pdf', type: 'application/pdf' },
  { name: 'facture-2026-11.pdf', type: 'application/pdf' },
  { name: 'rapport-audit-q4.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { name: 'scan-cni-client.png', type: 'image/png' },
  { name: 'bon-de-commande.pdf', type: 'application/pdf' },
  { name: 'releve-bancaire.pdf', type: 'application/pdf' },
  { name: 'attestation-assurance.pdf', type: 'application/pdf' },
  { name: 'proces-verbal-reunion.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
];

const USERS = ['wassim', 'claire.m', 'nadia.b', 'thomas.r'];
const SIEM_RULES = ['FREQUENCE_ANORMALE', 'HORAIRE_INHABITUEL', 'EXTENSION_SUSPECTE'];

/** Hash pseudo-aléatoire déterministe (forme sha256, 64 caractères hex) à but cosmétique. */
function fakeHash(seed: string): string {
  let h = 0xdeadbeef ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 2654435761);
    h = (h ^ (h >>> 13)) >>> 0;
  }
  let out = '';
  let x = h >>> 0;
  for (let i = 0; i < 8; i++) {
    x = (Math.imul(x ^ (x >>> 15), 2246822519) ^ (x >>> 13)) >>> 0;
    out += x.toString(16).padStart(8, '0');
  }
  return out;
}

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export class DemoStore {
  documents: DocumentDto[] = [];
  readonly ocrEntries = new Map<number, OcrEntry>();
  auditEntries: AuditEntry[] = [];
  integrityEntries: IntegrityEntry[] = [];
  notifications: NotificationEntry[] = [];
  alerts: SiemAlert[] = [];

  private nextId = 1;
  private nextSeq = 1;
  private readonly docStage = new Map<number, Stage>();
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.seed();
  }

  /** Démarre la simulation "temps réel" ; sans effet si déjà démarrée. */
  start(): void {
    if (this.intervalHandle) return;
    this.intervalHandle = setInterval(() => this.tick(), 4000);
  }

  // --- Lecture ----------------------------------------------------------

  listDocuments(): DocumentDto[] {
    return this.documents;
  }

  getDocument(id: number): DocumentDto | undefined {
    return this.documents.find((d) => d.id === id);
  }

  getOcr(docId: number): OcrEntry | undefined {
    return this.ocrEntries.get(docId);
  }

  listIntegrity(): IntegrityEntry[] {
    return this.integrityEntries;
  }

  listAudit(): AuditEntry[] {
    return this.auditEntries;
  }

  listNotifications(): NotificationEntry[] {
    return this.notifications;
  }

  listAlerts(): SiemAlert[] {
    return this.alerts;
  }

  // --- Écriture simulée ---------------------------------------------------

  /** Simule un upload utilisateur (bouton / drag&drop dans l'UI documents). */
  uploadDocument(filename: string, contentType: string, size: number, uploadedBy: string): DocumentDto {
    return this.createDocument(filename, contentType || 'application/octet-stream', size || 10_240, uploadedBy || 'demo', 0);
  }

  private createDocument(filename: string, contentType: string, size: number, uploadedBy: string, ageMinutes: number): DocumentDto {
    const id = this.nextId++;
    const doc: DocumentDto = {
      id,
      filename,
      contentType,
      size,
      storageKey: `demo/${id}/${filename}`,
      uploadedBy,
      uploadedAt: isoMinutesAgo(ageMinutes),
    };
    this.documents.push(doc);
    this.docStage.set(id, 0);
    this.addAudit(id, 'CREATION', uploadedBy, ageMinutes);
    return doc;
  }

  private addAudit(docId: number, action: string, actor: string, ageMinutes: number): void {
    this.auditEntries.unshift({
      eventId: `evt-${this.auditEntries.length + 1}-${docId}`,
      docId,
      action,
      actor,
      occurredAt: isoMinutesAgo(ageMinutes),
    });
  }

  private addOcr(docId: number, ageMinutes: number): void {
    this.ocrEntries.set(docId, {
      docId,
      text: 'Texte extrait simulé pour la démo (OCR).',
      engine: 'tesseract-demo',
      extractedAt: isoMinutesAgo(ageMinutes),
    });
  }

  private addIntegrity(docId: number, ageMinutes: number): void {
    const prevHash = this.integrityEntries.length
      ? this.integrityEntries[this.integrityEntries.length - 1].chainHash
      : fakeHash('genesis');
    const docHash = fakeHash(`doc-${docId}-${this.nextSeq}`);
    const seq = this.nextSeq++;
    this.integrityEntries.push({
      seq,
      docId,
      docHash,
      prevHash,
      chainHash: fakeHash(prevHash + docHash),
      createdAt: isoMinutesAgo(ageMinutes),
    });
  }

  private addNotification(docId: number, recipient: string, ageMinutes: number): void {
    this.notifications.unshift({
      id: this.notifications.length + 1,
      docId,
      recipient: `${recipient}@demo.local`,
      status: 'ENVOYE',
      sentAt: isoMinutesAgo(ageMinutes),
    });
  }

  private addAlert(docId: number, ageMinutes: number): void {
    const rule = SIEM_RULES[Math.floor(Math.random() * SIEM_RULES.length)];
    this.alerts.unshift({
      id: this.alerts.length + 1,
      docId,
      rule,
      severity: Math.random() < 0.3 ? 'ELEVEE' : Math.random() < 0.6 ? 'MOYENNE' : 'FAIBLE',
      detail: `Règle ${rule} déclenchée (simulation démo) sur le document #${docId}.`,
      raisedAt: isoMinutesAgo(ageMinutes),
    });
  }

  /** Peuple un état initial plausible pour que l'UI ne soit jamais vide au premier rendu. */
  private seed(): void {
    const seedSpecs: Array<{ file: (typeof FILE_POOL)[number]; stage: Stage; age: number; user: string }> = [
      { file: FILE_POOL[0], stage: 4, age: 180, user: USERS[0] },
      { file: FILE_POOL[1], stage: 4, age: 150, user: USERS[1] },
      { file: FILE_POOL[2], stage: 3, age: 95, user: USERS[2] },
      { file: FILE_POOL[3], stage: 2, age: 60, user: USERS[0] },
      { file: FILE_POOL[4], stage: 1, age: 25, user: USERS[3] },
      { file: FILE_POOL[5], stage: 0, age: 4, user: USERS[1] },
    ];

    for (const spec of seedSpecs) {
      const id = this.nextId;
      this.createDocument(spec.file.name, spec.file.type, 20_000 + id * 3500, spec.user, spec.age);
      this.advanceTo(id, spec.stage, spec.age);
    }

    // Une alerte SIEM déjà présente pour que l'écran "Alertes SIEM" ne soit pas vide.
    this.addAlert(1, 170);
    // Un évènement d'audit supplémentaire (mise à jour) pour varier la piste d'audit.
    this.addAudit(2, 'MISE_A_JOUR', USERS[1], 140);
  }

  /** Fait avancer un document jusqu'à l'étape `target`, en posant les horodatages dans le passé. */
  private advanceTo(docId: number, target: Stage, startAgeMinutes: number): void {
    const step = Math.max(1, Math.floor(startAgeMinutes / 4));
    let age = startAgeMinutes - step;
    for (let stage = 1 as Stage; stage <= target; stage++) {
      this.applyStage(docId, stage, Math.max(age, 0));
      age -= step;
    }
    this.docStage.set(docId, target);
  }

  private applyStage(docId: number, stage: Stage, ageMinutes: number): void {
    const doc = this.getDocument(docId);
    if (!doc) return;
    switch (stage) {
      case 1:
        this.addOcr(docId, ageMinutes);
        break;
      case 2:
        this.addIntegrity(docId, ageMinutes);
        break;
      case 3:
        this.addNotification(docId, doc.uploadedBy, ageMinutes);
        break;
    }
  }

  /** Avance la simulation d'un "tick" : progresse un document en cours, ou en fait arriver un nouveau. */
  private tick(): void {
    const inProgress = [...this.docStage.entries()].find(([, stage]) => stage < 4);

    if (inProgress) {
      const [docId, stage] = inProgress;
      const nextStage = (stage + 1) as Stage;
      this.applyStage(docId, nextStage, 0);
      this.docStage.set(docId, nextStage);
      if (nextStage === 3 && Math.random() < 0.2) {
        this.addAlert(docId, 0);
      }
      return;
    }

    // Plus rien en cours : fait arriver un nouveau document (nouvel évènement CDC simulé).
    const file = FILE_POOL[Math.floor(Math.random() * FILE_POOL.length)];
    const user = USERS[Math.floor(Math.random() * USERS.length)];
    this.createDocument(file.name, file.type, 15_000 + Math.floor(Math.random() * 500_000), user, 0);

    // Borne la taille des listes pour une démo longue durée.
    const CAP = 40;
    if (this.documents.length > CAP) {
      const removed = this.documents.splice(0, this.documents.length - CAP);
      for (const doc of removed) {
        this.ocrEntries.delete(doc.id);
        this.docStage.delete(doc.id);
      }
    }
  }
}

let instance: DemoStore | null = null;

/** Accès au magasin démo partagé (singleton), démarré au premier appel. */
export function getDemoStore(): DemoStore {
  if (!instance) {
    instance = new DemoStore();
    instance.start();
  }
  return instance;
}
