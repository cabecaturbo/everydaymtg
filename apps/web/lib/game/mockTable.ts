import {
  PROTOCOL_VERSION,
  type Answer,
  type CardView,
  type ClientMessage,
  type CostView,
  type Decision,
  type GameEvent,
  type GameSnapshot,
  type PlayerView,
  type ServerMessage,
  type StackItemView,
  type Step,
  type TableTransport,
  type TargetRef,
  type TransportStatus,
} from "@everyday/protocol";
import { DEMO_CARDS, demoDeck, scryfallImage, type DemoCardDef } from "./cards";

/**
 * The demo table: a stand-in for the real table server, running in the
 * browser. It speaks the same protocol, so every screen built against it
 * works unchanged against the XMage bridge later.
 *
 * It knows a tiny slice of the rules (generic mana, creatures, combat,
 * a few spells, commander damage). The friends at the table are scripted
 * so you can feel the pace of a real round. It is not an AI opponent and
 * isn't meant to play well.
 */

interface DCard {
  id: string;
  def: DemoCardDef;
  ownerId: string;
  controllerId: string;
  tapped: boolean;
  sick: boolean;
  damage: number;
  attacking?: string;
  blocking?: string;
  isCommander?: boolean;
}

interface DPlayer {
  id: string;
  name: string;
  color: PlayerView["color"];
  isYou: boolean;
  life: number;
  library: DCard[];
  hand: DCard[];
  battlefield: DCard[];
  graveyard: DCard[];
  exile: DCard[];
  command: DCard[];
  commanderDamage: Record<string, number>;
  commanderCasts: number;
  landsPlayed: number;
  lost: boolean;
  mulligans: number;
}

interface DStackItem {
  id: string;
  card: DCard;
  controllerId: string;
  targets: TargetRef[];
}

export interface MockTableOptions {
  players?: 2 | 3 | 4;
  playerName?: string;
  /** Delay between the scripted friends' actions, in ms. */
  pace?: number;
  seed?: number;
}

const SEATS: Array<{ name: string; color: PlayerView["color"]; land: string; commander: string }> = [
  { name: "You", color: "B", land: "Swamp", commander: "Trazyn the Infinite" },
  { name: "Sam", color: "R", land: "Mountain", commander: "Krenko, Mob Boss" },
  { name: "Riley", color: "U", land: "Island", commander: "Atraxa, Praetors' Voice" },
  { name: "Jo", color: "G", land: "Forest", commander: "Hazezon, Shaper of Sand" },
];

class Closed extends Error {}

export class MockTable implements TableTransport {
  private listeners = new Set<(m: ServerMessage) => void>();
  private statusListeners = new Set<(s: TransportStatus) => void>();
  private players: DPlayer[] = [];
  private stack: DStackItem[] = [];
  private activeIdx = 0;
  private step: Step = "untap";
  private round = 0;
  private turnNumber = 0;
  private decisionsThisTurn = 0;
  private version = 0;
  private nextId = 1;
  private pendingDecision: { decision: Decision; resolve: (a: Answer) => void } | null = null;
  private waiting: GameSnapshot["waiting"] = null;
  private closed = false;
  private started = false;
  private winnerId?: string;
  private endReason?: string;
  private rng: () => number;
  private readonly pace: number;
  private readonly seatCount: number;
  private readonly playerName: string;

  constructor(options: MockTableOptions = {}) {
    this.seatCount = options.players ?? 4;
    this.pace = options.pace ?? 700;
    this.playerName = options.playerName?.trim() || "You";
    this.rng = mulberry32(options.seed ?? Date.now());
  }

  // --- TableTransport -------------------------------------------------------

  connect() {
    if (this.started) return;
    this.started = true;
    this.setStatus("open");
    this.emit({ type: "hello", protocolVersion: PROTOCOL_VERSION, serverTime: Date.now() });
    this.run().catch((err) => {
      if (!(err instanceof Closed)) {
        console.error(err);
        this.emit({ type: "error", message: "The demo table hit a problem. Start a new game.", recoverable: false });
      }
    });
  }

  send(message: ClientMessage) {
    switch (message.type) {
      case "answer": {
        const pending = this.pendingDecision;
        if (pending && pending.decision.id === message.decisionId) {
          this.pendingDecision = null;
          this.emit({ type: "decisionCleared", decisionId: message.decisionId });
          pending.resolve(message.answer);
        }
        break;
      }
      case "chat":
        this.emit({ type: "chat", message: { id: this.id("chat"), playerId: "p0", text: message.text, at: Date.now() } });
        break;
      case "music":
        this.emit({ type: "music", music: message.music });
        break;
      case "concede":
        this.lose(this.players[0]!, "You conceded.");
        this.checkGameOver();
        this.publish();
        break;
      default:
        break;
    }
  }

  onMessage(listener: (m: ServerMessage) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (s: TransportStatus) => void) {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  close() {
    this.closed = true;
    this.setStatus("closed");
    this.pendingDecision?.resolve({ pass: true });
  }

  // --- Game flow ------------------------------------------------------------

  private async run() {
    this.setup();
    this.publish();
    await this.mulligan(this.players[0]!);
    for (const bot of this.players.slice(1)) this.log("mulligan", `${bot.name} kept seven cards.`, bot.id);
    while (!this.winnerId) {
      await this.takeTurn();
      if (this.winnerId) break;
      this.advanceActive();
    }
    this.publish();
  }

  private setup() {
    this.players = SEATS.slice(0, this.seatCount).map((seat, i) => {
      const id = `p${i}`;
      const player: DPlayer = {
        id,
        name: i === 0 ? this.playerName : seat.name,
        color: seat.color,
        isYou: i === 0,
        life: 40,
        library: [],
        hand: [],
        battlefield: [],
        graveyard: [],
        exile: [],
        command: [],
        commanderDamage: {},
        commanderCasts: 0,
        landsPlayed: 0,
        lost: false,
        mulligans: 0,
      };
      player.library = shuffle(demoDeck(seat.land).map((name) => this.makeCard(name, id)), this.rng);
      const commander = this.makeCard(seat.commander, id);
      commander.isCommander = true;
      player.command.push(commander);
      for (let d = 0; d < 7; d++) this.draw(player, false);
      return player;
    });
  }

  private async mulligan(you: DPlayer) {
    for (;;) {
      const answer = await this.ask({
        kind: "mulligan",
        prompt: you.mulligans === 0 ? "Keep this hand?" : `Keep this hand? (mulligan ${you.mulligans})`,
        why: `${count(you.hand, (c) => c.def.kind === "land")} lands in seven cards.`,
        options: [
          { id: "keep", label: "Keep" },
          { id: "mulligan", label: you.mulligans === 0 ? "Mulligan (free)" : "Mulligan" },
        ],
        min: 1,
        max: 1,
        cancellable: false,
      });
      if (answer.optionIds?.[0] !== "mulligan") break;
      you.mulligans++;
      you.library.push(...you.hand.splice(0));
      you.library = shuffle(you.library, this.rng);
      for (let d = 0; d < 7; d++) this.draw(you, false);
      this.log("mulligan", "You took a mulligan.", you.id);
      this.publish();
    }
    const toBottom = Math.max(0, you.mulligans - 1);
    if (toBottom > 0) {
      const answer = await this.ask({
        kind: "chooseCards",
        prompt: `Put ${toBottom} ${toBottom === 1 ? "card" : "cards"} on the bottom of your library.`,
        options: you.hand.map((c) => ({ id: c.id, label: c.def.name, cardId: c.id })),
        min: toBottom,
        max: toBottom,
        cancellable: false,
      });
      for (const id of answer.optionIds ?? []) {
        const card = take(you.hand, id);
        if (card) you.library.unshift(card);
      }
    }
    this.log("mulligan", "You kept your hand.", you.id);
  }

  private async takeTurn() {
    const active = this.active();
    if (this.activeIdx === 0 || this.round === 0) this.round++;
    this.turnNumber++;
    this.decisionsThisTurn = 0;
    active.landsPlayed = 0;
    this.waiting = active.isYou ? null : { playerId: active.id, doing: "taking their turn", since: Date.now() };
    this.log("turnStart", active.isYou ? "Your turn." : `${active.name}'s turn.`, active.id);

    // Untap and upkeep happen without stopping anyone.
    this.setStep("untap");
    for (const card of active.battlefield) {
      card.tapped = false;
      card.sick = false;
    }
    this.setStep("upkeep");

    this.setStep("draw");
    const skipDraw = this.turnNumber === 1 && this.livePlayers().length === 2;
    if (!skipDraw) this.draw(active, true);
    this.publish();

    this.setStep("main1");
    if (active.isYou) await this.yourMainPhase(active, "main1");
    else await this.botMainPhase(active);
    if (this.winnerId) return;

    await this.combat(active);
    if (this.winnerId) return;

    this.setStep("main2");
    if (active.isYou) await this.yourMainPhase(active, "main2");
    else await this.botMainPhase(active, true);

    // Never let your own turn vanish without a beat to see what you drew.
    if (active.isYou && this.decisionsThisTurn === 0) {
      this.log("log", "Nothing to play this turn, so it ends after a moment.", active.id);
      await this.pause(1.6);
    }

    this.setStep("end");
    for (const p of this.players) for (const c of p.battlefield) c.damage = 0;
    this.setStep("cleanup");
    this.publish();
    if (!active.isYou) await this.pause(0.5);
  }

  private async yourMainPhase(you: DPlayer, step: "main1" | "main2") {
    for (;;) {
      const playable = this.playableCards(you, true);
      const hasAttackers = step === "main1" && this.eligibleAttackers(you).length > 0;
      if (playable.length === 0) return; // smart stop: nothing to do here
      const lands = playable.filter((id) => this.findCard(id)?.def.kind === "land");
      const mana = this.availableMana(you);
      const prompt =
        lands.length > 0 && you.landsPlayed === 0
          ? "Play a land"
          : `Cast spells. You have ${mana} mana.`;
      const answer = await this.ask({
        kind: "priority",
        prompt,
        why: lands.length > 0 && you.landsPlayed === 0 ? `Then cast spells with ${mana + 1} mana.` : undefined,
        options: playable.map((id) => this.playOption(you, id)),
        playable,
        passLabel: hasAttackers ? "Go to combat" : step === "main1" ? "End turn" : "End turn",
        min: 0,
        max: 1,
        cancellable: false,
      });
      if (answer.pass || !answer.optionIds?.length) return;
      await this.play(you, answer.optionIds[0]!);
      if (this.winnerId) return;
    }
  }

  private async botMainPhase(bot: DPlayer, second = false) {
    await this.pause(0.6);
    if (!second) {
      const land = bot.hand.find((c) => c.def.kind === "land");
      if (land && bot.landsPlayed === 0) {
        await this.play(bot, land.id);
        await this.pause(0.5);
      }
    }
    // Cast the most expensive thing it can, repeat.
    for (let guard = 0; guard < 4; guard++) {
      const options = this.playableCards(bot, true)
        .map((id) => this.findCard(id)!)
        .filter((c) => c.def.kind !== "land" && c.def.kind !== "instant" && !(c.def.effect?.kind === "draw" && this.rng() < 0.3));
      const commander = options.find((c) => c.isCommander);
      const choice = commander ?? options.sort((a, b) => b.def.cmc - a.def.cmc)[0];
      if (!choice) break;
      await this.play(bot, choice.id);
      if (this.winnerId) return;
      await this.pause(0.6);
    }
    // Sometimes bolt a creature or the leader.
    const bolt = bot.hand.find((c) => c.def.name === "Lightning Bolt");
    if (bolt && this.canAfford(bot, bolt) && this.rng() < 0.4) await this.play(bot, bolt.id);
  }

  // --- Playing cards ----------------------------------------------------------

  private playOption(player: DPlayer, cardId: string) {
    const card = this.findCard(cardId)!;
    return {
      id: cardId,
      label: card.def.kind === "land" ? `Play ${card.def.name}` : `Cast ${card.def.name}`,
      cardId,
      cost: card.def.kind === "land" ? undefined : this.costOf(player, card),
    };
  }

  private costOf(player: DPlayer, card: DCard): CostView {
    const parts: CostView["parts"] = [{ kind: "mana", symbols: card.def.manaCost }];
    if (card.isCommander && player.commanderCasts > 0) {
      parts.push({ kind: "other", text: `commander tax {${player.commanderCasts * 2}}` });
    }
    return { parts, sourceCardId: card.id, sourceName: card.def.name };
  }

  private async play(player: DPlayer, cardId: string) {
    const card = this.findCard(cardId);
    if (!card) return;
    if (card.def.kind === "land") {
      take(player.hand, card.id);
      player.battlefield.push(card);
      player.landsPlayed++;
      this.log("playLand", `${this.who(player)} played ${card.def.name}.`, player.id, [card.id], "hand", "battlefield");
      this.publish();
      return;
    }

    // Targets first, then pay: you can still back out before paying.
    let targets: TargetRef[] = [];
    const effect = card.def.effect;
    if (effect && effect.kind !== "draw" && effect.kind !== "gainLife") {
      const legal = this.legalTargets(player, card);
      if (legal.length === 0) return;
      if (player.isYou) {
        if (legal.length === 1) {
          targets = [legal[0]!];
          this.log("log", `Targeting ${this.targetName(legal[0]!)} (the only legal target).`, player.id);
        } else {
          const answer = await this.ask({
            kind: "chooseTargets",
            prompt: `Choose a target for ${card.def.name}`,
            why: card.def.oracleText,
            options: legal.map((t) => ({
              id: t.id,
              label: capitalize(this.targetName(t)),
              cardId: t.kind === "card" ? t.id : undefined,
              playerId: t.kind === "player" ? t.id : undefined,
            })),
            min: 1,
            max: 1,
            cancellable: true,
            sourceCardId: card.id,
          });
          if (answer.cancel || !answer.optionIds?.length) {
            this.log("log", `You didn't cast ${card.def.name}.`, player.id);
            return;
          }
          targets = legal.filter((t) => t.id === answer.optionIds![0]);
        }
      } else {
        targets = [this.botPickTarget(player, card, legal)];
      }
    }

    const cost = this.totalCost(player, card);
    const tapped = this.payMana(player, cost);
    if (tapped > 0) {
      this.log("tap", `${this.who(player)} tapped ${tapped} ${tapped === 1 ? "source" : "sources"} for mana.`, player.id, undefined, undefined, undefined, `mana-${player.id}`);
    }
    take(player.hand, card.id) ?? take(player.command, card.id);
    if (card.isCommander) player.commanderCasts++;
    const item: DStackItem = { id: this.id("stack"), card, controllerId: player.id, targets };
    this.stack.push(item);
    const targetText = targets.length ? ` targeting ${targets.map((t) => this.targetName(t, player)).join(" and ")}` : "";
    this.log("cast", `${this.who(player)} cast ${card.def.name}${targetText}.`, player.id, [card.id], "hand", "stack");
    this.publish();

    await this.responseWindow(player, item);
    this.resolveStack();
    this.checkGameOver();
    this.publish();
  }

  /** Everyone else gets a chance to respond, in turn order. Players who can't respond are skipped. */
  private async responseWindow(caster: DPlayer, item: DStackItem) {
    for (const other of this.inTurnOrderFrom(caster).slice(1)) {
      if (!this.stack.includes(item)) return;
      const instants = this.playableCards(other, false).filter((id) => {
        const c = this.findCard(id)!;
        return c.def.kind === "instant" && this.legalTargets(other, c).length + (c.def.effect?.kind === "gainLife" ? 1 : 0) > 0;
      });
      if (instants.length === 0) {
        if (other.isYou) this.log("pass", `You had no response to ${item.card.def.name}, so it resolves.`, other.id);
        continue;
      }
      if (other.isYou) {
        const answer = await this.ask({
          kind: "priority",
          prompt: `${caster.name} cast ${item.card.def.name}. Respond?`,
          why: item.card.def.oracleText || item.card.def.typeLine,
          options: instants.map((id) => this.playOption(other, id)),
          playable: instants,
          passLabel: "Let it resolve",
          min: 0,
          max: 1,
          cancellable: false,
        });
        if (!answer.pass && answer.optionIds?.length) await this.play(other, answer.optionIds[0]!);
      } else if (caster.isYou) {
        const counter = instants.map((id) => this.findCard(id)!).find((c) => c.def.effect?.kind === "counter");
        const worth = item.card.def.cmc >= 4 || item.card.isCommander;
        if (counter && worth && this.rng() < 0.6) {
          this.waiting = { playerId: other.id, doing: "deciding whether to respond", since: Date.now() };
          this.publish();
          await this.pause(0.8);
          await this.play(other, counter.id);
        }
      }
    }
  }

  private resolveStack() {
    while (this.stack.length) {
      const item = this.stack.pop()!;
      const controller = this.player(item.controllerId);
      const { def } = item.card;
      if (def.kind === "creature" || def.kind === "artifact") {
        item.card.sick = def.kind === "creature";
        item.card.tapped = false;
        controller.battlefield.push(item.card);
        this.log("resolve", `${def.name} entered the battlefield.`, controller.id, [item.card.id], "stack", "battlefield");
        continue;
      }
      const effect = def.effect;
      if (effect?.kind === "damage") {
        for (const t of item.targets) this.dealDamage(controller, item.card, t, effect.amount);
      } else if (effect?.kind === "destroy") {
        for (const t of item.targets) {
          const victim = this.findCard(t.id);
          if (victim) this.destroy(victim, `${victim.def.name} was destroyed.`);
        }
      } else if (effect?.kind === "draw") {
        for (let i = 0; i < effect.amount; i++) this.draw(controller, true);
      } else if (effect?.kind === "counter") {
        const target = item.targets[0];
        const countered = this.stack.find((s) => s.id === target?.id);
        if (countered) {
          this.stack = this.stack.filter((s) => s !== countered);
          this.toGraveyardOrCommand(countered.card);
          this.log("counter", `${countered.card.def.name} was countered.`, controller.id, [countered.card.id], "stack", "graveyard");
        }
      } else if (effect?.kind === "gainLife") {
        controller.life += effect.amount;
        this.log("lifeChange", `${this.who(controller)} gained ${effect.amount} life.`, controller.id, undefined, undefined, undefined, undefined, effect.amount);
      }
      this.toGraveyardOrCommand(item.card);
    }
  }

  // --- Combat -----------------------------------------------------------------

  private async combat(active: DPlayer) {
    const eligible = this.eligibleAttackers(active);
    if (eligible.length === 0) return;
    this.setStep("beginCombat");
    this.setStep("declareAttackers");

    let attacks: Record<string, string> = {};
    const opponents = this.livePlayers().filter((p) => p.id !== active.id);
    if (active.isYou) {
      const answer = await this.ask({
        kind: "declareAttackers",
        prompt: "Attack?",
        why: opponents.length > 1 ? "Pick creatures, then pick who they attack." : "Pick the creatures that attack.",
        options: [
          ...eligible.map((c) => ({ id: c.id, label: c.def.name, cardId: c.id, detail: `${c.def.power}/${c.def.toughness}` })),
          ...opponents.map((p) => ({ id: p.id, label: p.name, playerId: p.id, detail: `${p.life} life` })),
        ],
        min: 0,
        max: eligible.length,
        cancellable: false,
        passLabel: "Don't attack",
      });
      attacks = answer.attacks ?? {};
    } else {
      await this.pause(0.6);
      const target = this.botPickDefender(active, opponents);
      for (const c of eligible) {
        const defenders = target.battlefield.filter((b) => b.def.kind === "creature" && !b.tapped);
        const biggestBlocker = Math.max(0, ...defenders.map((d) => d.def.power ?? 0));
        if ((c.def.toughness ?? 0) > biggestBlocker || defenders.length === 0 || this.rng() < 0.35) attacks[c.id] = target.id;
      }
    }

    const attackers = Object.keys(attacks).map((id) => this.findCard(id)!).filter(Boolean);
    if (attackers.length === 0) {
      this.setStep("endCombat");
      return;
    }
    for (const a of attackers) {
      a.attacking = attacks[a.id];
      if (!/vigilance/i.test(a.def.oracleText)) a.tapped = true;
    }
    const byDefender = groupBy(attackers, (a) => a.attacking!);
    for (const [defenderId, group] of byDefender) {
      const defender = this.player(defenderId);
      this.log("attack", `${this.who(active)} attacked ${this.whom(defender)} with ${listNames(group.map((g) => g.def.name))}.`, active.id, group.map((g) => g.id), undefined, undefined, undefined, undefined, [defenderId]);
    }
    this.publish();

    this.setStep("declareBlockers");
    for (const [defenderId, group] of byDefender) {
      const defender = this.player(defenderId);
      const blockers = defender.battlefield.filter((c) => c.def.kind === "creature" && !c.tapped);
      if (blockers.length === 0) continue;
      let blocks: Record<string, string> = {};
      if (defender.isYou) {
        this.waiting = null;
        const answer = await this.ask({
          kind: "declareBlockers",
          prompt: "Block?",
          why: `${active.name} is attacking you with ${listNames(group.map((g) => `${g.def.name} (${g.def.power}/${g.def.toughness})`))}.`,
          options: [
            ...blockers.map((b) => ({ id: b.id, label: b.def.name, cardId: b.id, detail: `${b.def.power}/${b.def.toughness}` })),
            ...group.map((a) => ({ id: a.id, label: `Block ${a.def.name}`, cardId: a.id, detail: "attacker" })),
          ],
          min: 0,
          max: blockers.length,
          cancellable: false,
          passLabel: "No blocks",
        });
        blocks = answer.blocks ?? {};
      } else {
        this.waiting = { playerId: defender.id, doing: "choosing blockers", since: Date.now() };
        this.publish();
        await this.pause(0.6);
        blocks = this.botBlocks(group, blockers);
      }
      for (const [blockerId, attackerId] of Object.entries(blocks)) {
        const blocker = this.findCard(blockerId);
        const attacker = this.findCard(attackerId);
        if (!blocker || !attacker) continue;
        blocker.blocking = attackerId;
        this.log("block", `${this.who(defender)} blocked ${attacker.def.name} with ${blocker.def.name}.`, defender.id, [blocker.id, attacker.id]);
      }
    }
    this.waiting = active.isYou ? null : { playerId: active.id, doing: "taking their turn", since: Date.now() };
    this.publish();

    this.setStep("combatDamage");
    for (const attacker of attackers) {
      const defender = this.player(attacker.attacking!);
      const blockers = defender.battlefield.filter((b) => b.blocking === attacker.id);
      if (blockers.length === 0) {
        this.dealDamage(active, attacker, { kind: "player", id: defender.id }, attacker.def.power ?? 0, true);
      } else {
        for (const b of blockers) {
          this.dealDamage(active, attacker, { kind: "card", id: b.id }, attacker.def.power ?? 0, true);
          this.dealDamage(defender, b, { kind: "card", id: attacker.id }, b.def.power ?? 0, true);
        }
      }
    }
    for (const p of this.players) for (const c of p.battlefield) {
      c.attacking = undefined;
      c.blocking = undefined;
    }
    this.checkGameOver();
    this.setStep("endCombat");
    this.publish();
  }

  private dealDamage(sourceController: DPlayer, source: DCard, target: TargetRef, amount: number, combat = false) {
    if (amount <= 0) return;
    const lifelink = /lifelink/i.test(source.def.oracleText);
    const deathtouch = /deathtouch/i.test(source.def.oracleText);
    if (target.kind === "player") {
      const victim = this.player(target.id);
      victim.life -= amount;
      let text = `${source.def.name} dealt ${amount} damage to ${this.whom(victim)}.`;
      if (combat && source.isCommander) {
        victim.commanderDamage[source.id] = (victim.commanderDamage[source.id] ?? 0) + amount;
        text = `${source.def.name} dealt ${amount} commander damage to ${this.whom(victim)} (${victim.commanderDamage[source.id]} of 21).`;
      }
      this.log("damage", text, sourceController.id, [source.id], undefined, undefined, undefined, amount, [victim.id]);
    } else {
      const victim = this.findCard(target.id);
      if (!victim) return;
      victim.damage += amount;
      this.log("damage", `${source.def.name} dealt ${amount} damage to ${victim.def.name}.`, sourceController.id, [source.id], undefined, undefined, undefined, amount, [victim.id]);
      if (victim.damage >= (victim.def.toughness ?? 0) || deathtouch) this.destroy(victim, `${victim.def.name} died.`);
    }
    if (lifelink) sourceController.life += amount;
  }

  private destroy(card: DCard, text: string) {
    const controller = this.player(card.controllerId);
    if (!take(controller.battlefield, card.id)) return;
    card.tapped = false;
    card.damage = 0;
    card.attacking = undefined;
    card.blocking = undefined;
    this.toGraveyardOrCommand(card);
    this.log("move", text, controller.id, [card.id], "battlefield", card.isCommander ? "command" : "graveyard");
  }

  private toGraveyardOrCommand(card: DCard) {
    const owner = this.player(card.ownerId);
    if (card.isCommander) owner.command.push(card);
    else owner.graveyard.push(card);
  }

  // --- Bot helpers --------------------------------------------------------------

  private botPickDefender(active: DPlayer, opponents: DPlayer[]): DPlayer {
    const you = opponents.find((p) => p.isYou);
    if (you && this.rng() < 0.55) return you;
    return opponents.slice().sort((a, b) => a.life - b.life)[0]!;
  }

  private botBlocks(attackers: DCard[], blockers: DCard[]): Record<string, string> {
    const blocks: Record<string, string> = {};
    const free = blockers.slice();
    for (const a of attackers.slice().sort((x, y) => (y.def.power ?? 0) - (x.def.power ?? 0))) {
      const good = free.find((b) => (b.def.toughness ?? 0) > (a.def.power ?? 0) || (b.def.power ?? 0) >= (a.def.toughness ?? 0) || /deathtouch/i.test(b.def.oracleText));
      if (good) {
        blocks[good.id] = a.id;
        free.splice(free.indexOf(good), 1);
      }
    }
    return blocks;
  }

  private botPickTarget(bot: DPlayer, card: DCard, legal: TargetRef[]): TargetRef {
    const enemyCreatures = legal.filter((t) => t.kind === "card" && this.findCard(t.id)?.controllerId !== bot.id);
    if (card.def.effect?.kind === "damage") {
      const killable = enemyCreatures.find((t) => (this.findCard(t.id)?.def.toughness ?? 99) <= 3);
      if (killable) return killable;
      return legal.find((t) => t.kind === "player" && t.id !== bot.id) ?? legal[0]!;
    }
    if (card.def.effect?.kind === "counter") return legal[0]!;
    return enemyCreatures.sort((a, b) => (this.findCard(b.id)?.def.power ?? 0) - (this.findCard(a.id)?.def.power ?? 0))[0] ?? legal[0]!;
  }

  // --- Rules helpers ------------------------------------------------------------

  private playableCards(player: DPlayer, sorcerySpeed: boolean): string[] {
    if (player.lost) return [];
    const ids: string[] = [];
    const stackEmpty = this.stack.length === 0;
    for (const card of [...player.hand, ...player.command]) {
      const kind = card.def.kind;
      if (kind === "land") {
        if (sorcerySpeed && stackEmpty && player.landsPlayed < 1) ids.push(card.id);
        continue;
      }
      if (kind !== "instant" && !(sorcerySpeed && stackEmpty)) continue;
      if (!this.canAfford(player, card)) continue;
      if (card.def.effect && card.def.effect.kind !== "draw" && card.def.effect.kind !== "gainLife" && this.legalTargets(player, card).length === 0) continue;
      ids.push(card.id);
    }
    return ids;
  }

  private legalTargets(player: DPlayer, card: DCard): TargetRef[] {
    const effect = card.def.effect;
    if (!effect) return [];
    const creatures = this.livePlayers().flatMap((p) => p.battlefield.filter((c) => c.def.kind === "creature"));
    switch (effect.kind) {
      case "damage": {
        const players = this.livePlayers().map((p) => ({ kind: "player" as const, id: p.id }));
        const cards = creatures.map((c) => ({ kind: "card" as const, id: c.id }));
        if (effect.targets === "player") return players;
        if (effect.targets === "creature") return cards;
        return [...players.filter((p) => p.id !== player.id), ...cards, ...players.filter((p) => p.id === player.id)];
      }
      case "destroy":
        return creatures
          .filter((c) => !c.def.manaCost.includes("{B}"))
          .map((c) => ({ kind: "card" as const, id: c.id }));
      case "counter":
        return this.stack.filter((s) => s.controllerId !== player.id).map((s) => ({ kind: "stack" as const, id: s.id }));
      default:
        return [];
    }
  }

  private totalCost(player: DPlayer, card: DCard): number {
    return card.def.cmc + (card.isCommander ? player.commanderCasts * 2 : 0);
  }

  private canAfford(player: DPlayer, card: DCard): boolean {
    return this.availableMana(player) >= this.totalCost(player, card);
  }

  private manaSources(player: DPlayer): DCard[] {
    return player.battlefield.filter(
      (c) => !c.tapped && (c.def.produces || (c.def.name === "Llanowar Elves" && !c.sick)),
    );
  }

  private availableMana(player: DPlayer): number {
    return this.manaSources(player).reduce((sum, c) => sum + (c.def.produces ?? 1), 0);
  }

  /** Taps sources for exactly the cost where possible: lands first, then rocks, then creatures. */
  private payMana(player: DPlayer, amount: number): number {
    const sources = this.manaSources(player).sort((a, b) => rank(a) - rank(b));
    let paid = 0;
    let tapped = 0;
    for (const s of sources) {
      if (paid >= amount) break;
      const value = s.def.produces ?? 1;
      if (value > amount - paid && sources.some((o) => !o.tapped && o !== s && (o.def.produces ?? 1) <= amount - paid)) continue;
      s.tapped = true;
      paid += value;
      tapped++;
    }
    return tapped;

    function rank(c: DCard) {
      if (c.def.kind === "land") return 0;
      if (c.def.kind === "artifact") return 1;
      return 2;
    }
  }

  private eligibleAttackers(player: DPlayer): DCard[] {
    return player.battlefield.filter((c) => c.def.kind === "creature" && !c.tapped && !c.sick && c.def.name !== "Llanowar Elves");
  }

  private draw(player: DPlayer, announce: boolean) {
    const card = player.library.shift();
    if (!card) {
      if (announce) this.lose(player, `${player.name} couldn't draw from an empty library.`);
      return;
    }
    player.hand.push(card);
    if (announce) {
      this.log("draw", player.isYou ? `You drew ${card.def.name}.` : `${player.name} drew a card.`, player.id, player.isYou ? [card.id] : undefined, "library", "hand");
    }
  }

  private lose(player: DPlayer, reason: string) {
    if (player.lost) return;
    player.lost = true;
    for (const c of player.battlefield) c.tapped = true;
    this.log("playerLost", reason, player.id);
  }

  private checkGameOver() {
    for (const p of this.livePlayers()) {
      if (p.life <= 0) this.lose(p, `${p.isYou ? "You" : p.name} lost: life fell to ${p.life}.`);
      for (const [cardId, dmg] of Object.entries(p.commanderDamage)) {
        if (dmg >= 21 && !p.lost) {
          const name = this.findCard(cardId)?.def.name ?? "a commander";
          this.lose(p, `${p.isYou ? "You" : p.name} lost: 21 commander damage from ${name}.`);
          this.endReason = `21 commander damage from ${name}`;
        }
      }
    }
    const alive = this.livePlayers();
    if (alive.length <= 1 && !this.winnerId) {
      this.winnerId = alive[0]?.id ?? "none";
      this.endReason ??= alive[0] ? "being the last player standing" : "everyone losing at once";
      this.log("gameOver", alive[0] ? `${alive[0].isYou ? "You won" : `${alive[0].name} won`} by ${this.endReason}.` : "Nobody wins.", alive[0]?.id);
      this.pendingDecision?.resolve({ pass: true });
    }
  }

  // --- State and messages ---------------------------------------------------------

  private async ask(partial: Omit<Decision, "id">): Promise<Answer> {
    if (this.closed) throw new Closed();
    const decision: Decision = { ...partial, id: this.id("decision") };
    this.decisionsThisTurn++;
    this.waiting = null;
    this.publish();
    return new Promise<Answer>((resolve) => {
      this.pendingDecision = {
        decision,
        resolve: (answer) => {
          if (this.closed) return;
          resolve(answer);
        },
      };
      this.emit({ type: "decision", decision });
    });
  }

  private setStep(step: Step) {
    this.step = step;
    this.publish();
  }

  private publish() {
    if (this.closed) return;
    this.version++;
    this.emit({ type: "snapshot", snapshot: this.snapshot() });
  }

  private snapshot(): GameSnapshot {
    const you = this.players[0];
    return {
      gameId: "demo",
      version: this.version,
      format: "commander",
      round: Math.max(1, this.round),
      turnNumber: this.turnNumber,
      activePlayerId: this.active()?.id ?? "p0",
      priorityPlayerId: this.pendingDecision ? "p0" : (this.waiting?.playerId ?? null),
      step: this.step,
      turnOrder: this.players.map((p) => p.id),
      players: this.players.map((p) => this.playerView(p, p === you)),
      stack: this.stack.map((s): StackItemView => ({
        id: s.id,
        controllerId: s.controllerId,
        source: this.cardView(s.card),
        text: s.card.def.oracleText || s.card.def.typeLine,
        targets: s.targets,
        isAbility: false,
      })),
      you: you?.id ?? "p0",
      waiting: this.waiting,
      winnerId: this.winnerId,
      endReason: this.endReason,
    };
  }

  private playerView(p: DPlayer, isViewer: boolean): PlayerView {
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      life: p.life,
      poison: 0,
      handCount: p.hand.length,
      libraryCount: p.library.length,
      hand: isViewer ? p.hand.map((c) => this.cardView(c)) : undefined,
      battlefield: p.battlefield.map((c) => this.cardView(c)),
      graveyard: p.graveyard.map((c) => this.cardView(c)),
      exile: p.exile.map((c) => this.cardView(c)),
      command: p.command.map((c) => this.cardView(c)),
      commanderDamage: { ...p.commanderDamage },
      commanderTax: p.commanderCasts * 2,
      manaPool: {},
      landsPlayedThisTurn: p.landsPlayed,
      landsAllowedThisTurn: 1,
      connected: true,
      lost: p.lost,
    };
  }

  private cardView(c: DCard): CardView {
    return {
      id: c.id,
      name: c.def.name,
      imageUrl: scryfallImage(c.def.name),
      manaCost: c.def.manaCost,
      typeLine: c.def.typeLine,
      oracleText: c.def.oracleText,
      power: c.def.power !== undefined ? String(c.def.power) : undefined,
      toughness: c.def.toughness !== undefined ? String(c.def.toughness - c.damage) : undefined,
      controllerId: c.controllerId,
      ownerId: c.ownerId,
      tapped: c.tapped,
      summoningSick: c.sick,
      attacking: c.attacking,
      blocking: c.blocking,
      isCommander: c.isCommander,
    };
  }

  private log(
    kind: GameEvent["kind"],
    text: string,
    actorId?: string,
    cardIds?: string[],
    from?: GameEvent["from"],
    to?: GameEvent["to"],
    groupKey?: string,
    amount?: number,
    targetIds?: string[],
  ) {
    this.emit({
      type: "events",
      events: [{ id: this.id("ev"), at: Date.now(), kind, text, actorId, cardIds, from, to, groupKey, amount, targetIds }],
    });
  }

  private emit(message: ServerMessage) {
    if (this.closed) return;
    for (const l of this.listeners) l(message);
  }

  private setStatus(status: TransportStatus) {
    for (const l of this.statusListeners) l(status);
  }

  private async pause(beats: number) {
    if (this.closed) throw new Closed();
    await new Promise((r) => setTimeout(r, this.pace * beats));
    if (this.closed) throw new Closed();
  }

  private makeCard(name: string, ownerId: string): DCard {
    const def = DEMO_CARDS[name];
    if (!def) throw new Error(`Unknown demo card ${name}`);
    return { id: this.id("c"), def, ownerId, controllerId: ownerId, tapped: false, sick: false, damage: 0 };
  }

  private id(prefix: string) {
    return `${prefix}${this.nextId++}`;
  }

  private active() {
    return this.players[this.activeIdx]!;
  }

  private advanceActive() {
    for (let i = 1; i <= this.players.length; i++) {
      const idx = (this.activeIdx + i) % this.players.length;
      if (!this.players[idx]!.lost) {
        this.activeIdx = idx;
        return;
      }
    }
  }

  private livePlayers() {
    return this.players.filter((p) => !p.lost);
  }

  private inTurnOrderFrom(player: DPlayer): DPlayer[] {
    const start = this.players.indexOf(player);
    const ordered: DPlayer[] = [];
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[(start + i) % this.players.length]!;
      if (!p.lost) ordered.push(p);
    }
    return ordered;
  }

  private player(id: string) {
    return this.players.find((p) => p.id === id)!;
  }

  private findCard(id: string): DCard | undefined {
    for (const p of this.players) {
      for (const zone of [p.hand, p.battlefield, p.command, p.graveyard, p.library, p.exile]) {
        const hit = zone.find((c) => c.id === id);
        if (hit) return hit;
      }
    }
    return this.stack.find((s) => s.card.id === id)?.card;
  }

  private targetName(t: TargetRef, viewer?: DPlayer): string {
    if (t.kind === "player") {
      const p = this.player(t.id);
      if (viewer && p.id === viewer.id) return viewer.isYou ? "yourself" : "themselves";
      return p.isYou ? "you" : p.name;
    }
    if (t.kind === "stack") return this.stack.find((s) => s.id === t.id)?.card.def.name ?? "a spell";
    const c = this.findCard(t.id);
    if (!c) return "a card";
    const owner = this.player(c.controllerId);
    return owner.isYou ? `your ${c.def.name}` : `${owner.name}'s ${c.def.name}`;
  }

  private who(p: DPlayer) {
    return p.isYou ? "You" : p.name;
  }

  private whom(p: DPlayer) {
    return p.isYou ? "you" : p.name;
  }
}

// --- Small utilities -------------------------------------------------------------

function take<T extends { id: string }>(list: T[], id: string): T | undefined {
  const i = list.findIndex((x) => x.id === id);
  if (i === -1) return undefined;
  return list.splice(i, 1)[0];
}

function count<T>(list: T[], pred: (x: T) => boolean) {
  return list.filter(pred).length;
}

function groupBy<T>(list: T[], key: (x: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    map.set(k, [...(map.get(k) ?? []), x]);
  }
  return map;
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Button labels start with a capital ("You", "Your Sol Ring"); log sentences keep "you". */
function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
