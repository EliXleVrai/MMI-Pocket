'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Card = {
  id: string;
  name: string;
  genre: 'Personnage' | 'Objet' | 'Terrain' | 'Ultime';
  rarity: string;
  image_url: string | null;
  is_active: boolean;
};

type Definition = {
  card_id: string;
  max_hp: number | null;
  attack: number | null;
  defense: number | null;
  energy_cost: number;
  move_cost: number | null;
  effect_data: Record<string, unknown>;
};

type Skill = {
  id: string;
  name: string;
  description: string;
  category: string;
  energy_cost: number;
  cooldown_turns: number;
  target_config: Record<string, unknown>;
  effects: unknown[];
  activation_conditions: unknown[];
  is_active: boolean;
};

type CardSkill = {
  card_id: string;
  skill_id: string;
  slot: number;
};

type SkillForm = {
  name: string;
  description: string;
  category: string;
  energy_cost: string;
  cooldown_turns: string;
  target_config: string;
  effects: string;
  activation_conditions: string;
};

const emptySkillForm: SkillForm = {
  name: '',
  description: '',
  category: 'active',
  energy_cost: '0',
  cooldown_turns: '0',
  target_config: '{\n  "side": "enemy",\n  "count": 1\n}',
  effects: '[\n  {\n    "type": "damage",\n    "value": 2\n  }\n]',
  activation_conditions: '[]',
};

function parseJson(value: string, label: string) {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`Le champ « ${label} » contient un JSON invalide.`);
  }
}

function toInteger(value: string, label: string, minimum = 0) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`${label} doit être un nombre entier supérieur ou égal à ${minimum}.`);
  }
  return parsed;
}

export function CombatAdmin() {
  const supabase = createClient();

  const [cards, setCards] = useState<Card[]>([]);
  const [definitions, setDefinitions] = useState<Record<string, Definition>>({});
  const [skills, setSkills] = useState<Skill[]>([]);
  const [cardSkills, setCardSkills] = useState<CardSkill[]>([]);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [cardCategory, setCardCategory] = useState<'Tous' | 'Personnage' | 'Terrain' | 'Objet' | 'Ultime'>('Tous');
  const [cardSearch, setCardSearch] = useState('');
  const [tab, setTab] = useState<'cards' | 'skills'>('cards');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [maxHp, setMaxHp] = useState('10');
  const [attack, setAttack] = useState('3');
  const [defense, setDefense] = useState('1');
  const [energyCost, setEnergyCost] = useState('2');
  const [moveCost, setMoveCost] = useState('1');
  const [effectData, setEffectData] = useState('{}');
  const [skillSlotOne, setSkillSlotOne] = useState('');
  const [skillSlotTwo, setSkillSlotTwo] = useState('');

  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [skillForm, setSkillForm] = useState<SkillForm>(emptySkillForm);

  const selectedCard = useMemo(
    () => cards.find((card) => card.id === selectedCardId) ?? null,
    [cards, selectedCardId]
  );

  const activeSkills = useMemo(
    () => skills.filter((skill) => skill.is_active),
    [skills]
  );

  async function loadData() {
    setLoading(true);
    setError('');

    const [cardsResult, definitionsResult, skillsResult, linksResult] =
      await Promise.all([
        supabase
          .from('cards')
          .select('id, name, genre, rarity, image_url, is_active')
          .order('name'),
        supabase
          .from('battle_card_definitions')
          .select('card_id, max_hp, attack, defense, energy_cost, move_cost, effect_data'),
        supabase
          .from('battle_skills')
          .select('id, name, description, category, energy_cost, cooldown_turns, target_config, effects, activation_conditions, is_active')
          .order('name'),
        supabase
          .from('battle_card_skills')
          .select('card_id, skill_id, slot'),
      ]);

    const failed = [
      cardsResult.error,
      definitionsResult.error,
      skillsResult.error,
      linksResult.error,
    ].find(Boolean);

    if (failed) {
      setError(failed.message);
      setLoading(false);
      return;
    }

    const loadedCards = (cardsResult.data ?? []) as Card[];
    const loadedDefinitions = (definitionsResult.data ?? []) as Definition[];
    const loadedSkills = (skillsResult.data ?? []) as Skill[];
    const loadedLinks = (linksResult.data ?? []) as CardSkill[];

    setCards(loadedCards);
    setDefinitions(
      Object.fromEntries(loadedDefinitions.map((definition) => [definition.card_id, definition]))
    );
    setSkills(loadedSkills);
    setCardSkills(loadedLinks);

    setSelectedCardId((current) =>
      current && loadedCards.some((card) => card.id === current)
        ? current
        : loadedCards[0]?.id ?? ''
    );

    setLoading(false);
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (!selectedCard) return;

    const definition = definitions[selectedCard.id];
    setMaxHp(String(definition?.max_hp ?? 10));
    setAttack(String(definition?.attack ?? 3));
    setDefense(String(definition?.defense ?? 1));
    setEnergyCost(String(definition?.energy_cost ?? 2));
    setMoveCost(String(definition?.move_cost ?? 1));
    setEffectData(JSON.stringify(definition?.effect_data ?? {}, null, 2));

    const links = cardSkills
      .filter((link) => link.card_id === selectedCard.id)
      .sort((a, b) => a.slot - b.slot);

    setSkillSlotOne(links.find((link) => link.slot === 1)?.skill_id ?? '');
    setSkillSlotTwo(links.find((link) => link.slot === 2)?.skill_id ?? '');
  }, [selectedCard, definitions, cardSkills]);

  async function saveCardDefinition(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCard) return;

    setError('');
    setMessage('');

    if (skillSlotOne && skillSlotOne === skillSlotTwo) {
      setError('Une même compétence ne peut pas occuper les deux emplacements.');
      return;
    }

    setSaving(true);

    try {
      const isCharacter = selectedCard.genre === 'Personnage';
      const definition = {
        card_id: selectedCard.id,
        max_hp: isCharacter ? toInteger(maxHp, 'Les PV', 1) : null,
        attack: isCharacter ? toInteger(attack, 'L’attaque') : null,
        defense: isCharacter ? toInteger(defense, 'La défense') : null,
        energy_cost: toInteger(energyCost, 'Le coût énergétique'),
        move_cost: isCharacter ? toInteger(moveCost, 'Le coût de déplacement') : null,
        effect_data: parseJson(effectData, 'Données d’effet'),
        updated_at: new Date().toISOString(),
      };

      if (!definition.effect_data || typeof definition.effect_data !== 'object' || Array.isArray(definition.effect_data)) {
        throw new Error('Les données d’effet doivent être un objet JSON.');
      }

      const { error: saveError } = await supabase
        .from('battle_card_definitions')
        .upsert(definition, { onConflict: 'card_id' });

      if (saveError) throw saveError;

      const { error: deleteError } = await supabase
        .from('battle_card_skills')
        .delete()
        .eq('card_id', selectedCard.id);

      if (deleteError) throw deleteError;

      const associations: CardSkill[] = [];
      if (skillSlotOne) associations.push({ card_id: selectedCard.id, skill_id: skillSlotOne, slot: 1 });
      if (skillSlotTwo) associations.push({ card_id: selectedCard.id, skill_id: skillSlotTwo, slot: 2 });

      if (associations.length) {
        const { error: linkError } = await supabase
          .from('battle_card_skills')
          .insert(associations);

        if (linkError) throw linkError;
      }

      setMessage('Configuration de la carte enregistrée.');
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Une erreur est survenue.');
    } finally {
      setSaving(false);
    }
  }

  function startSkillEdit(skill: Skill) {
    setEditingSkillId(skill.id);
    setSkillForm({
      name: skill.name,
      description: skill.description,
      category: skill.category,
      energy_cost: String(skill.energy_cost),
      cooldown_turns: String(skill.cooldown_turns),
      target_config: JSON.stringify(skill.target_config ?? {}, null, 2),
      effects: JSON.stringify(skill.effects ?? [], null, 2),
      activation_conditions: JSON.stringify(skill.activation_conditions ?? [], null, 2),
    });
    setError('');
    setMessage('');
  }

  function resetSkillForm() {
    setEditingSkillId(null);
    setSkillForm(emptySkillForm);
  }

  async function saveSkill(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);

    try {
      const payload = {
        name: skillForm.name.trim(),
        description: skillForm.description.trim(),
        category: skillForm.category,
        energy_cost: toInteger(skillForm.energy_cost, 'Le coût énergétique'),
        cooldown_turns: toInteger(skillForm.cooldown_turns, 'La recharge'),
        target_config: parseJson(skillForm.target_config, 'Cible'),
        effects: parseJson(skillForm.effects, 'Effets'),
        activation_conditions: parseJson(skillForm.activation_conditions, 'Conditions'),
        updated_at: new Date().toISOString(),
      };

      if (!payload.name) throw new Error('Le nom de la compétence est obligatoire.');
      if (!Array.isArray(payload.effects)) throw new Error('Les effets doivent être un tableau JSON.');
      if (!Array.isArray(payload.activation_conditions)) {
        throw new Error('Les conditions doivent être un tableau JSON.');
      }

      if (editingSkillId) {
        const { error: saveError } = await supabase
          .from('battle_skills')
          .update(payload)
          .eq('id', editingSkillId);
        if (saveError) throw saveError;
      } else {
        const { error: saveError } = await supabase
          .from('battle_skills')
          .insert(payload);
        if (saveError) throw saveError;
      }

      setMessage(editingSkillId ? 'Compétence modifiée.' : 'Compétence créée.');
      resetSkillForm();
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Une erreur est survenue.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleSkill(skill: Skill) {
    setError('');
    setMessage('');
    const { error: updateError } = await supabase
      .from('battle_skills')
      .update({ is_active: !skill.is_active, updated_at: new Date().toISOString() })
      .eq('id', skill.id);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setMessage(skill.is_active ? 'Compétence désactivée.' : 'Compétence réactivée.');
    await loadData();
  }

  return (
    <section className="combat-admin">
      <div className="combat-admin-header">
        <div>
          <span className="combat-eyebrow">OUTILS ADMINISTRATEUR</span>
          <h2>Configuration des cartes</h2>
          <p>Les cartes restent dans le TCG. Ici, on configure uniquement leurs données de combat.</p>
        </div>
        <div className="combat-counts">
          <span>{cards.length} cartes</span>
          <span>{skills.length} compétences</span>
        </div>
      </div>

      <div className="combat-tabs" role="tablist" aria-label="Gestion du combat">
        <button type="button" className={tab === 'cards' ? 'active' : ''} onClick={() => setTab('cards')}>
          Cartes
        </button>
        <button type="button" className={tab === 'skills' ? 'active' : ''} onClick={() => setTab('skills')}>
          Compétences
        </button>
      </div>

      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success">{message}</p>}

      {loading ? (
        <p>Chargement des données Combat...</p>
      ) : tab === 'cards' ? (
        <div className="combat-card-workspace">
          <aside className="combat-card-picker">
            <div className="combat-card-picker-heading">
              <div>
                <h3>Cartes à configurer</h3>
                <p>{cards.filter((card) => Boolean(definitions[card.id])).length} / {cards.length} cartes configurées</p>
              </div>
            </div>
            <div className="deck-card-toolbar">
              <div className="deck-category-tabs" role="tablist" aria-label="Catégorie de cartes à configurer">
                {(['Tous', 'Personnage', 'Terrain', 'Objet', 'Ultime'] as const).map((category) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={cardCategory === category}
                    className={cardCategory === category ? 'active' : ''}
                    key={category}
                    onClick={() => setCardCategory(category)}
                  >
                    {category === 'Tous' ? 'Toutes' : category === 'Objet' ? 'Objets' : category === 'Terrain' ? 'Terrains' : category === 'Ultime' ? 'Ultimes' : 'Personnages'}
                    <span>{cards.filter((card) => category === 'Tous' || card.genre === category).length}</span>
                  </button>
                ))}
              </div>
              <input
                className="deck-card-search"
                type="search"
                value={cardSearch}
                onChange={(event) => setCardSearch(event.target.value)}
                placeholder="Rechercher une carte..."
                aria-label="Rechercher une carte à configurer"
              />
            </div>
            <div className="combat-card-picker-grid">
              {cards
                .filter((card) => cardCategory === 'Tous' || card.genre === cardCategory)
                .filter((card) => card.name.toLocaleLowerCase('fr').includes(cardSearch.trim().toLocaleLowerCase('fr')))
                .map((card) => {
                  const configured = Boolean(definitions[card.id]);
                  return (
                    <button
                      type="button"
                      key={card.id}
                      className={`deck-card-tile combat-config-card ${selectedCardId === card.id ? 'selected' : ''} ${configured ? 'configured' : ''}`}
                      onClick={() => setSelectedCardId(card.id)}
                      aria-pressed={selectedCardId === card.id}
                    >
                      <span className="deck-card-art">
                        {card.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={card.image_url} alt="" loading="lazy" />
                        ) : (
                          <span>{card.genre === 'Personnage' ? '♟' : card.genre === 'Terrain' ? '⌂' : card.genre === 'Ultime' ? '★' : '✦'}</span>
                        )}
                        <b className="deck-card-quantity-badge">{configured ? 'OK' : 'À faire'}</b>
                      </span>
                      <span className="deck-card-tile-info">
                        <strong title={card.name}>{card.name}</strong>
                        <small>{card.genre} · {card.rarity}</small>
                        <small>{card.is_active ? 'Carte active' : 'Carte inactive'}</small>
                      </span>
                    </button>
                  );
                })}
              {cards.filter((card) => (cardCategory === 'Tous' || card.genre === cardCategory) && card.name.toLocaleLowerCase('fr').includes(cardSearch.trim().toLocaleLowerCase('fr'))).length === 0 && (
                <p className="combat-deck-empty-note">Aucune carte ne correspond à cette recherche.</p>
              )}
            </div>
          </aside>

          {selectedCard ? (
            <form className="combat-editor" onSubmit={saveCardDefinition}>
              <div className="combat-editor-title">
                <div>
                  <span className="combat-eyebrow">{selectedCard.genre.toUpperCase()} · {selectedCard.rarity.toUpperCase()}</span>
                  <h3>{selectedCard.name}</h3>
                </div>
                <span className={definitions[selectedCard.id] ? 'combat-status done' : 'combat-status'}>
                  {definitions[selectedCard.id] ? 'Configurée' : 'Non configurée'}
                </span>
              </div>

              {selectedCard.genre === 'Personnage' ? (
                <div className="combat-fields-grid">
                  <label>Points de vie max.
                    <input type="number" min="1" step="1" value={maxHp} onChange={(e) => setMaxHp(e.target.value)} required />
                  </label>
                  <label>Attaque
                    <input type="number" min="0" step="1" value={attack} onChange={(e) => setAttack(e.target.value)} required />
                  </label>
                  <label>Défense
                    <input type="number" min="0" step="1" value={defense} onChange={(e) => setDefense(e.target.value)} required />
                  </label>
                  <label>Coût de déplacement
                    <input type="number" min="0" step="1" value={moveCost} onChange={(e) => setMoveCost(e.target.value)} required />
                  </label>
                </div>
              ) : (
                <p className="combat-info-note">
                  {selectedCard.genre === 'Objet'
                    ? 'Les objets n’ont pas de statistiques de personnage. Leurs effets seront définis dans leurs données d’effet.'
                    : selectedCard.genre === 'Ultime' ? 'Les cartes Ultime sont configurées séparément des personnages, objets et terrains. Leur activation sera gérée par la jauge ultime du joueur.' : 'Les terrains n’ont pas de statistiques de personnage. Leurs effets et leur durée seront définis dans leurs données d’effet.'}
                </p>
              )}

              <label className="combat-single-field">Coût énergétique
                <input type="number" min="0" step="1" value={energyCost} onChange={(e) => setEnergyCost(e.target.value)} required />
              </label>

              <label>Données d’effet complémentaires (JSON)
                <textarea
                  className="combat-json-input"
                  rows={5}
                  spellCheck={false}
                  value={effectData}
                  onChange={(e) => setEffectData(e.target.value)}
                />
              </label>

              <div className="combat-skill-assignment">
                <div>
                  <h4>Compétences associées</h4>
                  <p>Un personnage peut posséder deux compétences. Les objets, terrains et cartes Ultime n’en utilisent pas pour le moment.</p>
                </div>
                {selectedCard.genre === 'Personnage' ? (
                  <div className="combat-fields-grid">
                    <label>Compétence 1
                      <select value={skillSlotOne} onChange={(e) => setSkillSlotOne(e.target.value)}>
                        <option value="">Aucune</option>
                        {activeSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
                      </select>
                    </label>
                    <label>Compétence 2
                      <select value={skillSlotTwo} onChange={(e) => setSkillSlotTwo(e.target.value)}>
                        <option value="">Aucune</option>
                        {activeSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
                      </select>
                    </label>
                  </div>
                ) : null}
              </div>

              <div className="combat-actions">
                <button className="button-primary" type="submit" disabled={saving}>
                  {saving ? 'Enregistrement...' : 'Enregistrer la configuration'}
                </button>
              </div>
            </form>
          ) : (
            <div className="combat-editor"><p>Aucune carte disponible.</p></div>
          )}
        </div>
      ) : (
        <div className="combat-skills-workspace">
          <div className="combat-skills-list">
            <div className="combat-list-heading">
              <div>
                <h3>Bibliothèque des compétences</h3>
                <p>Les modèles peuvent être réutilisés par plusieurs personnages.</p>
              </div>
              <button type="button" className="button-secondary" onClick={resetSkillForm}>Nouvelle compétence</button>
            </div>

            {skills.length === 0 ? <p>Aucune compétence créée.</p> : skills.map((skill) => (
              <article className={skill.is_active ? 'combat-skill-item' : 'combat-skill-item disabled'} key={skill.id}>
                <div>
                  <strong>{skill.name}</strong>
                  <p>{skill.description || 'Aucune description.'}</p>
                  <small>{skill.category} · {skill.energy_cost} énergie · recharge {skill.cooldown_turns} tour(s)</small>
                </div>
                <div className="combat-skill-actions">
                  <button type="button" className="button-secondary" onClick={() => startSkillEdit(skill)}>Modifier</button>
                  <button type="button" className="button-secondary" onClick={() => void toggleSkill(skill)}>
                    {skill.is_active ? 'Désactiver' : 'Réactiver'}
                  </button>
                </div>
              </article>
            ))}
          </div>

          <form className="combat-editor combat-skill-form" onSubmit={saveSkill}>
            <div>
              <span className="combat-eyebrow">ÉDITEUR DE MODÈLE</span>
              <h3>{editingSkillId ? 'Modifier une compétence' : 'Créer une compétence'}</h3>
            </div>
            <label>Nom
              <input value={skillForm.name} onChange={(e) => setSkillForm({ ...skillForm, name: e.target.value })} maxLength={80} required />
            </label>
            <label>Description
              <textarea rows={2} value={skillForm.description} onChange={(e) => setSkillForm({ ...skillForm, description: e.target.value })} />
            </label>
            <div className="combat-fields-grid">
              <label>Catégorie
                <select value={skillForm.category} onChange={(e) => setSkillForm({ ...skillForm, category: e.target.value })}>
                  <option value="active">Active</option>
                  <option value="passive">Passive</option>
                  <option value="triggered">Déclenchée</option>
                </select>
              </label>
              <label>Coût énergétique
                <input type="number" min="0" step="1" value={skillForm.energy_cost} onChange={(e) => setSkillForm({ ...skillForm, energy_cost: e.target.value })} />
              </label>
              <label>Recharge (tours)
                <input type="number" min="0" step="1" value={skillForm.cooldown_turns} onChange={(e) => setSkillForm({ ...skillForm, cooldown_turns: e.target.value })} />
              </label>
            </div>
            <label>Cible (JSON)
              <textarea className="combat-json-input" rows={5} spellCheck={false} value={skillForm.target_config} onChange={(e) => setSkillForm({ ...skillForm, target_config: e.target.value })} />
            </label>
            <label>Effets (tableau JSON)
              <textarea className="combat-json-input" rows={7} spellCheck={false} value={skillForm.effects} onChange={(e) => setSkillForm({ ...skillForm, effects: e.target.value })} />
            </label>
            <label>Conditions d’activation (tableau JSON)
              <textarea className="combat-json-input" rows={5} spellCheck={false} value={skillForm.activation_conditions} onChange={(e) => setSkillForm({ ...skillForm, activation_conditions: e.target.value })} />
            </label>
            <div className="combat-actions">
              <button className="button-primary" type="submit" disabled={saving}>{saving ? 'Enregistrement...' : editingSkillId ? 'Enregistrer' : 'Créer la compétence'}</button>
              {editingSkillId && <button className="button-secondary" type="button" onClick={resetSkillForm}>Annuler</button>}
            </div>
            <p className="combat-info-note">Les champs JSON sont enregistrés tels quels. Le moteur de combat interprétera leurs types d’effets et leurs conditions dans une prochaine étape.</p>
          </form>
        </div>
      )}
    </section>
  );
}
