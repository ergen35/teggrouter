# teggrouter — Document de projet

Plateforme de routing et de revente d'accès à des modèles IA (GPT, Claude, et autres), exposée sous forme d'API pour intégration dans des outils de coding, avec une interface web de gestion de compte, de crédits, de support, un catalogue de modèles public, une documentation d'intégration par outil, et une interface d'administration/modération.

---

# Partie I — Description détaillée du projet

## 1. Vision & modèle économique

teggrouter permet à des développeurs d'accéder à plusieurs modèles IA (**claude, gpt, qwen, deepseek, glm**) via une API compatible OpenAI, à un tarif inférieur à celui des fournisseurs officiels, en s'appuyant sur un fournisseur tiers proposant ces modèles à bas coût.

- **Usage principal** : une API (`api.teggrouter.com`) que les utilisateurs intègrent directement dans leurs outils de coding (Cursor, Codex, Zed, Continue, Cline, etc.). Il n'y a pas de chat web dans l'interface pour le moment. **Plusieurs surfaces sont exposées** — `/v1/chat/completions`, `/v1/responses` et `/v1/messages` — parce que les outils visés ne parlent pas tous la même : Codex utilise Responses nativement, Cursor et Zed parlent chat-completions, et les clients Claude natifs attendent `/v1/messages` (§8.1, §12).
- **Facturation** : par système de crédits prépayés. Les forfaits ci-dessous font seuls autorité sur le prix du crédit — il n'y a pas de taux unique affiché, les trois paliers donnent 320, 333 et 340 crédits par dollar. Les crédits sont **sécables** : un prix de tranche vaut 3.5 crédits, d'où le stockage en `numeric(20, 6)` (§5). Sans cette divisibilité, la granularité entière ferait sauter la marge de 39 % à 54 % d'un cran de prix à l'autre.
- **Forfaits actuels** :

  | Forfait | Crédits | Crédits par dollar |
  |---|---|---|
  | 25$ | 8 000 | 320 |
  | 60$ | 20 000 | 333 |
  | 100$ | 34 000 | 340 |

  ⚠️ **Invariant : les crédits par dollar restent croissants avec la taille du forfait.** Toute grille de forfaits passe ce contrôle avant publication. Un palier intermédiaire moins avantageux que le petit se lit depuis `/pricing` en deux divisions — deux packs à 25 $ contre un pack à 60 $ — et transforme la page de tarifs en argument contre l'achat qu'elle recommande.

- **Paiement** : DodoPayments, utilisé strictement comme **processeur de paiement** (encaissement + notification de succès/échec), facturé en $ uniquement (pas d'autre devise à gérer). Il ne porte aucune logique de crédit ou d'usage — voir §8.2.
- **Politique de remboursement** : aucun remboursement n'est possible, quel que soit le motif — page publique dédiée (§7.1), référencée depuis le parcours d'achat.
- **Fournisseur unique, sans repli** : si le fournisseur tombe, la plateforme passe en mode maintenance. Conséquence assumée.
- **Facturation par tranche, calculée localement** : le fournisseur facture une **requête réussie** selon le *total* de tokens — entrée plus sortie — par paliers, et non au token. Les tokens en cache et de raisonnement sont déjà inclus dans ce total et ne sont pas comptés deux fois. Le coût est donc une fonction fermée d'une seule variable que nous calculons nous-mêmes ; il n'y a **aucun champ de coût à lire** dans leur réponse. Voir §8.1bis pour la fonction et son assiette.

  Le champ `usage.credits` **n'existe pas** chez le fournisseur et n'est pas annoncé : aucune partie de la plateforme ne l'attend, ne le lit, ni ne conditionne un débit à son apparition.

- **Tarifs bas assumés, marge sous 50 %.** La grille vise **moins de 50 % de marge**, souvent moins. Ce n'est pas un défaut de conception à corriger plus tard : c'est la politique.

- **Le crédit vendu est une dette d'inférence.** Le taux d'achat chez le fournisseur ne dicte pas la trésorerie : la marge est prélevée avant rechargement, et seul le reliquat repart en cauris. Tout crédit vendu et non dépensé engage donc des cauris qu'il faut avoir en face. La réserve à maintenir vaut `crédits en circulation × max(cauris ÷ crédits)` sur **toutes** les tranches — le pire rapport, jamais le moyen, parce que l'utilisateur dépense son solde comme il l'entend et rien ne le contraint à une répartition. Règle utile : **la part du revenu d'un forfait retirable en sécurité est exactement la marge de sa tranche la moins rentable** (§8.1bis, et l'écran §7.3 qui la calcule).

- **La tranche est un argument commercial.** Une requête de 90 000 tokens coûte le même prix qu'une de 15 000 — l'inverse du modèle au token, où le gros contexte punit. C'est un avantage réel pour l'usage agentique, à mettre en avant sur `/`, `/pricing` et l'onglet Pricing du catalogue. Contrepartie assumée : le prix plancher d'une requête rend teggrouter structurellement non compétitif sur la complétion inline, un appel par pause de frappe. Les guides d'intégration (§7.1) privilégient donc les outils agentiques.
- **Alerte de solde bas** : un seul e-mail envoyé lorsqu'il reste moins de 10% des crédits du **dernier achat réussi**. Un compte crédité uniquement par ajustement admin, sans achat, n'a pas de seuil et ne déclenche donc pas d'alerte — voir §8.6.
- **Catalogue de modèles public** : à la manière d'OpenRouter, une liste consultable sans connexion et une fiche détaillée par modèle avec onglets Pricing/Uptime/Performance/Integration, plus une description longue rédigée en markdown (voir §7.1, §7bis, §8.10).
- **Documentation d'intégration par outil** : une page dédiée par outil de coding supporté. Priorité aux trois premiers guides : **Codex, Cursor, Zed** (voir §7.1).
- **Support** : géré par le staff (admin et modérateurs) directement dans l'interface admin, avec notification Telegram à chaque nouveau ticket/message (voir §7.3, §8.9).
- **Cadre légal** : CGU/CGV, politique de confidentialité et mentions légales (conformité RGPD), politique de fair use (pas de liste de contenus interdits), rédigées sous une **juridiction internationale, sans pays spécifié**. Engagement explicite : **les prompts et réponses ne sont pas utilisés pour entraîner des modèles** — affiché dans la politique de confidentialité et repris dans la FAQ (voir §7.1).
- **Droits RGPD de l'utilisateur** : suppression de compte en libre-service depuis `(app)/settings` (voir §7.2) ; export des données personnelles sur demande via ticket support, traité manuellement par le staff (voir §7.3, §8.12).
- **Sauvegarde/reprise après sinistre (Postgres, VPS)** : gérée directement par Eric, hors périmètre de ce document.

## 2. Composants du système

teggrouter est composé de **trois services indépendants** hébergés sur un **VPS auto-géré** (voir §12). La plateforme web et le service d'ingestion partagent une base de données Postgres commune (schéma partagé via le package `@teggrouter/db`, voir plus bas) ; **LiteLLM a la sienne, séparée** — il exécute ses propres migrations Prisma et crée une vingtaine de tables `LiteLLM_*`, et les laisser cohabiter avec celles que drizzle-kit gouverne finit par un `db:push` qui se heurte à Prisma. Cette séparation rend par ailleurs possible la réconciliation d'usage du §8.4 :

1. **LiteLLM Proxy** — expose l'API compatible OpenAI (`api.teggrouter.com`). Gère les clés virtuelles par utilisateur, le routing vers le fournisseur IA, les hooks de contrôle, et un endpoint `/health` utilisé pour le monitoring de disponibilité (voir §8.1ter).
2. **Plateforme web (SvelteKit)** — pages publiques (accueil, pricing, politique de remboursement, CGU/CGV, confidentialité, fair use, FAQ, catalogue de modèles, docs d'intégration), inscription/connexion, achat de crédits, solde, historique, clés API, support (déclenchement uniquement — la réponse se fait côté admin), notifications, et interface admin/modération. **Ne reçoit et ne traite aucun webhook externe, n'héberge aucune Inngest function.**
3. **Service d'ingestion (ElysiaJS + Bun)** — seul point d'entrée pour tout ce qui est asynchrone/externe : Inngest functions, webhook DodoPayments, suivi d'usage LiteLLM, health-checks, **notifications Telegram**, **envoi d'e-mails transactionnels via Resend**. Seul service à écrire dans les tables d'usage et de facturation. **Ne conserve aucun contenu de prompt ni de réponse** — le callback LiteLLM ne lui envoie que des compteurs (§8.1bis), jamais le texte.

**Organisation du monorepo** — pas de workspace manager (ni workspaces npm/pnpm/bun, ni turborepo) : quatre packages indépendants, chacun avec son `package.json`, son `bun install` et son `bun.lock`.

```
teggrouter/
├── apps/
│   ├── web/          # SvelteKit
│   └── ingestion/    # ElysiaJS + Bun
├── litellm-proxy/    # Dockerfile, config.yaml, hooks Python — artefact de déploiement
└── packages/
    ├── db/           # @teggrouter/db — schéma Drizzle, createDb(), migrations
    └── shared/       # @teggrouter/shared — pricing, constantes, events Inngest, forfaits,
                       #   drivers e-mail/Telegram (§8.1bis, §8.4)
```

`litellm-proxy/` n'est **pas** un cinquième paquet : ni `package.json`, ni `bun install`, ni
dépendance déclarée. C'est ce qu'on monte dans le conteneur LiteLLM — le seul code non-TypeScript
de la plateforme, et il tient en un fichier de hooks.

Les deux services déclarent `"@teggrouter/db": "file:../../packages/db"` et
`"@teggrouter/shared": "file:../../packages/shared"`. Les deux packages sont en **TypeScript
brut, sans étape de build** : Vite les transpile côté web (via `ssr.noExternal`, qui les fait
inliner dans le bundle serveur au lieu de les externaliser), Bun les exécute directement côté
ingestion. `@teggrouter/db`, lui, ne déclare **pas** de dépendance `file:` vers
`@teggrouter/shared` — un lien imbriqué à trois niveaux casse `bun install` (mesuré, détaillé
dans `packages/db/README.md`) — et importe ses exports par un chemin relatif à la place.
`packages/shared` a sa propre racine sûre pour le navigateur (`.`) et des sous-chemins
serveur (`./email`, `./telegram`) qui importent `node:fs`.

Trois contraintes du lien `file:` de Bun, détaillées dans `packages/db/README.md` :

- `packages/db` doit avoir **son propre `node_modules`** — c'est là que se résolvent ses imports de `drizzle-orm`/`postgres`, pas dans ceux du consommateur. On installe donc dans `packages/db` **en premier**.
- Ajouter un **fichier** dans `packages/db/src/` impose un `bun install` dans chaque consommateur.
- Ajouter une **dépendance** à `packages/db` impose de supprimer et régénérer les `bun.lock` des consommateurs.

```
                    ┌──────────────────────┐
   Navigateur  ───▶ │   SvelteKit (SSR)    │───▶ Postgres (Drizzle — provisioning + lecture stats)
                    │  pages publiques +   │
                    │  (app) + (admin)      │
                    │  remote functions ────┼──────┐   (inngest.send() uniquement)
                    └─────────┬────────────┘      │
                              │ appels admin API   │
                              ▼                    ▼
                    ┌──────────────────────┐   ┌───────────────────────┐
                    │   LiteLLM Proxy      │   │  Inngest (event bus)  │
                    │◀── api.teggrouter.com│   └───────────┬───────────┘
                    │  (users → outils     │               │
                    │   de coding)         │               │
                    │  3 surfaces API       │               │
                    └─────────┬────────────┘               │
                              │ events usage                │
                              ▼                              ▼
                    ┌────────────────────────────────────────────────┐
                    │  Service d'ingestion (ElysiaJS + Bun)           │
                    │  - héberge les Inngest functions (serve())      │
                    │  - reçoit le webhook DodoPayments               │
                    │  - VALIDE le paiement et CRÉDITE le solde       │
                    │  - calcule la tranche, débite si réussie        │
                    │  - check dispo fournisseur (gratuit)            │
                    │  - notifie le staff via Telegram                │
                    │  - envoie les e-mails transactionnels (Resend)  │
                    │  - seul service à écrire usage_events /         │
                    │    credit_purchases / provider_health_checks    │
                    └────────────────────────────────────────────────┘
```

Principe directeur à ne jamais enfreindre : **SvelteKit ne proxifie jamais l'inférence, ne reçoit jamais de webhook, n'héberge jamais d'Inngest function.**

## 3. Stack technique complète (packages)

### Core web
| Package | Version installée | Rôle |
|---|---|---|
| `@sveltejs/kit` | `3.0.0-next.27` | Framework |
| `svelte` | `5.57.0` | Runes |
| `vite` | `8.3.0` | Build |
| `@sveltejs/adapter-node` | `6.0.0-next.12` | Adapter de production |
| `typescript` (strict) | `6.0.3` | Typage |

**`Handle` et `ServerInit` vivent dans `@sveltejs/kit/hooks`**, pas dans `@sveltejs/kit` : la documentation publique décrit encore Kit 2 et donne la mauvaise origine. Établi par sonde TypeScript, `node_modules` étant en lecture interdite.

**Il n'y a pas de `svelte.config.js`** : sur cette branche de Kit, toute la configuration (adapter, `preprocess`, `extensions`, `compilerOptions`, `experimental.remoteFunctions`) est passée en options du plugin `sveltekit()` dans `vite.config.ts`.

### Variables d'environnement
Kit 3 impose les *explicit environment variables* : `$env/*` et `$app/environment` disparaissent au profit de `$app/env`, `$app/env/private` et `$app/env/public`. Les variables sont déclarées dans `apps/web/src/env.ts` via `defineEnvVars()` (`@sveltejs/kit/env`), chacune configurée par un objet à quatre options :

| Option | Effet |
|---|---|
| `description` | Documentation affichée au survol, reprise en JSDoc dans les types générés |
| `public: true` | Expose la variable via `$app/env/public` et `%sveltekit.env.X%` dans `app.html`. **Par défaut tout est privé** — la convention de préfixe `PUBLIC_` n'a plus cours |
| `schema` | Validateur [Standard Schema](https://standardschema.dev/), donc **Zod**. Valeur invalide ⇒ l'app refuse de démarrer ou de builder |
| `static: true` | Inline la valeur au build. **Par défaut dynamique**, donc lue au runtime — indispensable pour un conteneur dont les variables arrivent au démarrage |

Le fail-fast du §11 est donc porté par le `schema` de chaque variable, et non par un `parse(process.env)` maison. **Ce mécanisme est propre à SvelteKit** : `$app/env/*` sont des modules virtuels résolus par le plugin Vite, inexistants sur disque. Le service d'ingestion (Bun, hors Vite) et `packages/db/drizzle.config.ts` gardent donc une validation Zod explicite sur `Bun.env` / `process.env`.

### Accès aux données côté client : remote functions
Voir détail précédent — `query()`/`command()`/`form()` depuis `$app/server`, `*.remote.ts` dans `lib/remote/`, seul mécanisme pour lectures/mutations/commandes internes à l'app, schémas Zod (`StandardSchemaV1`).

### Données
| Package | Rôle |
|---|---|
| `drizzle-orm`, `drizzle-kit` | ORM + migrations |
| `postgres` (ou `pg`) | Driver Postgres |
| `zod` | Validation |

### Contenu long / fiches modèles
| Package | Rôle |
|---|---|
| `mdsvex` (via son pipeline remark/rehype sous-jacent, pas en tant que preprocessor Svelte plein) | Rendu markdown → HTML des fiches modèles, avec support frontmatter, blocs de code, etc. |

> **Décision reportée.** Le scaffold câble aujourd'hui mdsvex en preprocessor Svelte classique (`extensions: ['.svx', '.md']` dans `vite.config.ts`), ce qui couvre du contenu versionné mais pas le rendu de markdown stocké en base. L'arbitrage décrit ci-dessous est à trancher avant J3, pas avant.

**Nuance importante** : mdsvex, utilisé en mode standard (preprocessor Svelte sur des fichiers `.svx`), permet d'embarquer de vrais composants Svelte interactifs dans du markdown — puissant, mais pensé pour du contenu **de fichiers versionnés dans le repo**, écrit par un développeur et passé en revue de code. Ici, le contenu des fiches modèles doit être éditable dynamiquement par un admin/modérateur **sans redéploiement**, donc stocké en base (`model_docs.content_md`, voir §5) plutôt que comme fichiers `.svx`. Faire compiler du markdown admin-fourni en **composants Svelte exécutables à la volée** ouvrirait une brèche d'injection de code (un `<script>` dans le markdown deviendrait du JS exécuté). La décision retenue est donc : utiliser uniquement le pipeline markdown → HTML de mdsvex (remark/rehype), sans activer l'embarquement de composants Svelte dynamiques, pour le contenu stocké en base. **Point à vérifier techniquement avant de s'engager dessus** : mdsvex est avant tout pensé comme preprocessor de fichiers, pas comme convertisseur markdown→HTML autonome appelable à la volée sur une chaîne de caractères venant de la base — il faudra valider que sa fonction `compile()` s'utilise proprement dans ce mode, ou, si ce n'est pas confortable, basculer sur `remark`/`rehype` directement (dont mdsvex dépend de toute façon), avec un plugin de sanitization HTML (`rehype-sanitize`) en sortie — l'un ou l'autre donne le même résultat pour ce besoin précis. Le rendu (`lib/server/content/render-model-doc.ts`) est appelé à la fois pour la page publique et pour la prévisualisation en direct côté admin — un seul point de rendu, deux affichages. Un gabarit `lib/config/model-doc-template.md` (sections prédéfinies : Aperçu, Paramètres recommandés, Conseils de prompt, Limites connues) préremplit le contenu à la création d'une nouvelle fiche, pour rendre l'écriture rapide.

### Authentification (utilisateurs, modérateurs, admin)
| Package / plugin | Rôle |
|---|---|
| `better-auth/minimal` + adapter Drizzle | Auth fullstack. **Le point d'entrée `minimal`** (et non `better-auth`) : il désactive notamment `auth migrate`, drizzle-kit restant seul propriétaire des migrations |
| Provider Google (`socialProviders.google`) | Seul mode de connexion pour les utilisateurs standards |
| `emailAndPassword: { enabled: true }` | Connexion **et inscription** par mot de passe, pour les utilisateurs comme pour le staff (§6.1). L'interrupteur est global et l'inscription est désormais voulue ; ce qui sépare les deux publics est le `role`, refusé à l'écriture par le plugin `admin`. Les comptes staff se créent tout de même par `admin.createUser`, seul moyen de poser un rôle |
| plugin `admin` (`better-auth/plugins`) | Rôles étendus au-delà de `user`/`admin` par défaut — configuration d'un rôle personnalisé `moderator` avec un jeu de permissions restreint (accès aux tickets support, lecture seule du profil de l'utilisateur du ticket en cours, lecture seule du catalogue de modèles). Le ban/unban et `setUserPassword` restent des capacités du plugin réservées au rôle `admin` (voir §6.2) — le modérateur ne les utilise pas |
| plugin `twoFactor` (`better-auth/plugins`) | TOTP obligatoire sur tout compte staff (`admin` **et** `moderator`, par cohérence de sécurité vu l'accès à des données utilisateur) |

### Paiement (DodoPayments — processeur de paiement uniquement)
Inchangé — `dodopayments` (SDK core), `@dodopayments/sveltekit` (`Checkout()` uniquement côté SvelteKit), vérification webhook côté service d'ingestion.

### Emails transactionnels & marketing
| Package | Rôle | Où |
|---|---|---|
| `resend` | SDK officiel Resend | SvelteKit (e-mails better-auth : reset de mot de passe staff, synchrones par nature) et service d'ingestion (confirmation d'achat, alerte de solde bas à 90%) |

**Note** : `marketing_opt_in` (§5) conditionne le droit d'envoyer un e-mail marketing à un utilisateur, mais aucune interface de campagne (segmentation, envoi en masse) n'est conçue dans ce document — un envoi marketing se ferait pour l'instant manuellement (ex. export de la liste des `marketing_opt_in = true` puis envoi via le dashboard Resend), pas via une remote function admin dédiée. À concevoir séparément si le besoin devient récurrent.

### Notifications staff
Pas de package dédié — un simple appel `fetch` vers l'API Bot Telegram (`POST https://api.telegram.org/bot<token>/sendMessage`) suffit, déclenché depuis une Inngest function côté service d'ingestion à la création d'un ticket ou d'un nouveau message.

### Jobs / événements
| Package | Rôle | Où |
|---|---|---|
| `inngest` (SDK TS) | Émission d'events (`inngest.send()`) | SvelteKit (émetteur uniquement) |
| `inngest` (SDK TS, `serve()`) | Functions (usage, paiement, disponibilité fournisseur, réconciliation, Telegram, e-mails) | Service d'ingestion uniquement |
| `elysia`, runtime Bun | Serveur HTTP du service d'ingestion | Service d'ingestion |

### Modèles IA / routing
LiteLLM Proxy (Docker) — **image officielle à version épinglée exactement**, surmontée d'un `Dockerfile` de trois lignes qui ajoute un driver Postgres pour le hook de solde. Rien n'est forké : un `config.yaml` et un fichier Python de hooks, qui est le point d'extension documenté du proxy. Trois surfaces exposées (§8.1).

L'épinglage n'est pas de la prudence de principe. Les internes de LiteLLM sont porteurs et mesurés (§8.1bis) — il recalcule `total_tokens`, et ses deux chemins d'agrégation d'usage ne se comportent pas pareil. Une montée de version peut changer ça en silence, sur les chiffres qui décident de la facturation.

### Stockage objet (pièces jointes support)
| Package | Rôle |
|---|---|
| `@aws-sdk/client-s3` (compatible Cloudflare R2) | URLs présignées pour l'upload des pièces jointes de ticket (côté SvelteKit). **Seul usage de R2** — aucun contenu de prompt ni de réponse n'est jamais archivé (§8.7 abandonné, voir plus bas) |

### Observabilité applicative
| Package | Rôle | Où |
|---|---|---|
| `evlog` + `evlog/sveltekit` + `evlog/vite` | Logger applicatif "wide events" (un événement structuré par requête) | SvelteKit (`hooks.server.ts`) |
| `evlog` + `evlog/elysia` | Même principe | Service d'ingestion |
| `evlog/fs` — **décision actée** : drain fichier local (le plus simple sur le VPS auto-géré, pas de dépendance externe supplémentaire) | Destination des logs | Les deux services |

Voir §8.8 pour le détail. **evlog sert aux logs applicatifs/opérationnels** (requêtes, erreurs, latences) — jamais au contenu d'un prompt ou d'une réponse, qui n'est écrit nulle part sur la plateforme.

### UI / Design system
Pas de Tailwind ni de librairie de composants, HTML/CSS moderne, `lucide-svelte`, composants `ui/` façon shadcn, `Tabs` custom.

**Storybook 10** (`@storybook/sveltekit`, `@storybook/addon-docs`, `@storybook/addon-a11y`, `@storybook/addon-svelte-csf`, `@storybook/addon-vitest`) sert d'atelier du design system : chaque composant `ui/` est développé et documenté par une story. Les stories sont **colocalisées** avec leur composant (`Button.svelte` + `Button.stories.svelte`) — le glob de `.storybook/main.ts` (`../src/**/*.stories.@(js|ts|svelte)`) les couvre déjà. `addon-vitest` les exécute comme tests de rendu dans le projet Vitest `storybook` (voir Tests).

### Utilitaires
`date-fns`, `decimal.js`.

**Décision actée : pas de Redis.** En single-instance SvelteKit + un seul service d'ingestion, un cache in-memory par process suffit pour les candidats identifiés en §9. Redis n'apporterait de valeur que si un second process devait partager ce cache — à reconsidérer seulement si ce besoin apparaît.

### Tests
`vitest@4` en **mode navigateur** (`@vitest/browser-playwright` + `vitest-browser-svelte`), `playwright` pour l'E2E, `msw` (à ajouter) pour mocker Resend/Telegram. Pas de `@testing-library/svelte`.

La configuration Vitest déclare trois projets dans `vite.config.ts` :

| Projet | Périmètre |
|---|---|
| `client` | `src/**/*.svelte.{test,spec}.{js,ts}` dans Chromium headless, `src/lib/server/**` exclu |
| `server` | `src/**/*.{test,spec}.{js,ts}` en environnement Node |
| `storybook` | les stories, exécutées via `@storybook/addon-vitest` |

### Qualité
`eslint`, `eslint-plugin-svelte`, `@typescript-eslint`, `prettier`, `prettier-plugin-svelte`, `husky`, `lint-staged` — inchangé.

### Outillage d'exploitation
| Outil | Rôle |
|---|---|
| Bun | Exécute directement le script TypeScript de création du premier compte admin — `"create-admin": "bun run scripts/create-admin.ts"`. Pas besoin de `tsx` : Bun lit le TypeScript nativement |

## 4. Arborescence du monorepo

**Alias `#lib`** : `apps/web/package.json` déclare un *subpath import* Node (`"imports": { "#lib": "./src/lib/index.js", "#lib/*": "./src/lib/*" }`), utilisé dans tout le code serveur (`hooks.server.ts`, `auth.ts`, …) à la place du `$lib` habituel de SvelteKit. Vite et le CLI better-auth le résolvent sans problème ; **TypeScript, non** — `moduleResolution: "bundler"` refuse une cible sans extension explicite, ce qui produit les erreurs `Cannot find module '#lib/…'` que rapporte `bun run check`. Correctif à appliquer à l'Étape 1 : ajouter `"paths": { "#lib/*": ["./src/lib/*"] }` dans `apps/web/tsconfig.json`, ou écrire les imports avec extension.

### `apps/web` — service web (SvelteKit)

```
apps/web/
├── .storybook/                         # main.ts (glob des stories), preview.ts
├── src/
│   ├── env.ts                          # defineEnvVars() — déclaration de toutes les variables (§11)
│   ├── lib/
│   │   ├── server/
│   │   │   ├── db/
│   │   │   │   └── index.ts            # singleton : createDb(DATABASE_URL) — schéma dans packages/db
│   │   │   ├── auth.ts                 # better-auth : google + emailAndPassword (disableSignUp) + admin + twoFactor
│   │   │   ├── litellm/
│   │   │   │   ├── client.ts
│   │   │   │   └── types.ts
│   │   │   ├── payments/
│   │   │   │   └── dodopayments.ts
│   │   │   ├── storage/
│   │   │   │   └── r2.ts               # presigned URLs (uploads support)
│   │   │   ├── email/
│   │   │   │   └── resend.ts           # utilisé uniquement pour le reset password better-auth (staff)
│   │   │   ├── content/
│   │   │   │   └── render-model-doc.ts # rendu markdown → HTML (mdsvex, mode markdown seul)
│   │   │   ├── inngest/
│   │   │   │   └── client.ts           # émetteur d'events uniquement (inngest.send())
│   │   │   ├── stats/
│   │   │   │   └── admin-stats.ts
│   │   │   └── cache.ts
│   │   ├── pricing.ts                  # tierFor / creditsFor / evaluate / recommendSaleTiers /
│   │   │                                # billableTokens (§8.1bis). HORS de server/ : l'écran admin
│   │   │                                # évalue en direct dans le navigateur et le serveur
│   │   │                                # revalide avec le MÊME code — deux implémentations
│   │   │                                # dériveraient, sur les seuls chiffres qui décident si la
│   │   │                                # plateforme gagne de l'argent
│   │   ├── permissions.ts              # createAccessControl : rôles user/moderator/admin (§6.2).
│   │   │                                # HORS de server/ : le client better-auth doit recevoir
│   │   │                                # le même `ac`/`roles`, et SvelteKit interdit d'importer
│   │   │                                # server/ côté navigateur
│   │   ├── auth-client.ts               # createAuthClient + adminClient + twoFactorClient
│   │   ├── remote/
│   │   │   ├── credits.remote.ts       # query: getBalance, getBalanceHistory (achats + ajustements)
│   │   │   ├── checkout.remote.ts      # form: initiatePurchase
│   │   │   ├── api-keys.remote.ts
│   │   │   ├── models.remote.ts        # query: listModels, getModel, getModelDoc,
│   │   │   │                           #        getModelUptime, getModelPerformance
│   │   │   ├── usage.remote.ts
│   │   │   ├── support.remote.ts       # query/form utilisateur (créer ticket, envoyer message)
│   │   │   ├── attachments.remote.ts   # pièces jointes (l'upload passe par l'app, §8.5)
│   │   │   ├── settings.remote.ts      # getAccountSettings / updateMarketingOptIn / deleteAccount
│   │   │   ├── system-messages.remote.ts # lecture publique de la bannière/popup active (§5)
│   │   │   ├── notifications.remote.ts # query: listNotifications / command: markAsRead
│   │   │   ├── admin-billing.remote.ts # query: getBillingPolicy / command: applyBillingPolicy
│   │   │   │                           #   requireAdminActor() strict — cette table porte le taux
│   │   │   │                           #   d'achat, jamais visible d'un modérateur
│   │   │   └── admin-*.remote.ts       # le module admin unique du plan initial a été éclaté en
│   │   │                               # cinq, par domaine plutôt que par rôle :
│   │   │                               #   admin-users.remote.ts        (liste, détail, ban,
│   │   │                               #                                 ajustement, export RGPD)
│   │   │                               #   admin-staff.remote.ts        (liste staff, setPassword)
│   │   │                               #   admin-support.remote.ts      (tickets, réponse, escalade)
│   │   │                               #   admin-models.remote.ts       (toggles, fiche markdown)
│   │   │                               #   admin-metrics.remote.ts      (stats, paiements)
│   │   │                               #   admin-announcements.remote.ts (annonces, system_messages)
│   │   ├── config/
│   │   │   ├── integrations.ts         # config statique des outils supportés
│   │   │   └── model-doc-template.md   # gabarit markdown pour une nouvelle fiche modèle
│   │   ├── schemas/
│   │   │   ├── auth.schema.ts
│   │   │   ├── credits.schema.ts
│   │   │   ├── support.schema.ts
│   │   │   ├── api-key.schema.ts
│   │   │   └── admin.schema.ts
│   │   ├── components/                 # chaque composant est accompagné de son *.stories.svelte
│   │   │   ├── ui/
│   │   │   ├── credits/
│   │   │   ├── models/                 # inclut ModelDescriptionBody (rendu mdsvex)
│   │   │   ├── integrations/
│   │   │   ├── api-keys/
│   │   │   ├── support/
│   │   │   ├── notifications/          # NotificationBell, NotificationList, NotificationItem
│   │   │   ├── settings/               # MarketingOptInToggle, DeleteAccountDialog
│   │   │   ├── admin/                  # inclut AdminTicketThread, ModelDocEditor (textarea + preview)
│   │   │   └── layout/
│   │   └── utils/
│   ├── routes/
│   │   ├── +layout.server.ts           # session, banner messages, user global
│   │   ├── +layout.svelte              # inclut NotificationBell si connecté
│   │   ├── (marketing)/
│   │   │   ├── +page.svelte
│   │   │   ├── pricing/
│   │   │   ├── refund-policy/
│   │   │   ├── terms/                  # CGU/CGV
│   │   │   ├── privacy/                # politique de confidentialité + mentions légales (RGPD)
│   │   │   ├── fair-use-policy/
│   │   │   ├── faq/                    # inclut "vos prompts ne servent pas à l'entraînement"
│   │   │   ├── models/
│   │   │   │   ├── +page.svelte
│   │   │   │   └── [slug]/
│   │   │   │       └── +page.svelte    # ModelDescriptionBody + tabs Pricing/Uptime/Performance/Integration
│   │   │   └── docs/
│   │   │       └── integrations/
│   │   │           ├── +page.svelte
│   │   │           └── [tool]/
│   │   │               └── +page.svelte
│   │   ├── (auth)/
│   │   │   └── login/
│   │   ├── (app)/
│   │   │   ├── dashboard/
│   │   │   ├── credits/
│   │   │   │   ├── +page.svelte        # historique unifié achats + ajustements (cadeau/bonus/réconciliation)
│   │   │   │   └── buy/
│   │   │   ├── api-keys/
│   │   │   ├── usage/
│   │   │   ├── settings/               # opt-in e-mails marketing, suppression de compte
│   │   │   └── support/
│   │   │       ├── +page.svelte
│   │   │       └── [ticketId]/         # l'utilisateur écrit ici, la réponse vient du staff côté admin
│   │   ├── (admin)/                    # accessible role "admin" OU "moderator" (garde globale) ;
│   │   │   └── admin/                  # sous-garde par section, voir §6.2
│   │   │       ├── login/
│   │   │       ├── +layout.server.ts   # role in ["admin","moderator"], sinon redirect
│   │   │       ├── +page.svelte
│   │   │       ├── support/            # accessible admin + moderator
│   │   │       │   ├── +page.svelte
│   │   │       │   └── [ticketId]/
│   │   │       ├── announcements/      # admin uniquement — diffusion de notifications in-app
│   │   │       ├── users/              # admin uniquement
│   │   │       │   ├── +page.svelte
│   │   │       │   └── [userId]/
│   │   │       ├── payments/           # admin uniquement
│   │   │       ├── stats/              # admin uniquement
│   │   │       ├── models/             # lecture : admin + moderator ; édition : admin uniquement
│   │   │       │   ├── +page.svelte
│   │   │       │   └── [slug]/
│   │   │       │       └── edit/       # ModelDocEditor (markdown + preview mdsvex)
│   │   │       ├── billing/            # admin uniquement — évaluateur de rentabilité (§7.3)
│   │   │       └── settings/
│   │   │           └── security/       # admin uniquement
│   │   ├── banned/
│   │   └── api/
│   │       ├── checkout/+server.ts
│   │       └── auth/[...all]/+server.ts # INDISPENSABLE : sans elle /api/auth/* répond 404
│   │                                    # en production (§7.4)
│   ├── hooks.server.ts                 # init() migrations, session, handleError (sans lui une
│   │                                   # erreur serveur ne laisse aucune trace), evlog hooks
│   └── app.d.ts
├── scripts/
│   └── create-admin.ts                 # crée le tout premier compte admin depuis ADMIN_DEFAULT_EMAIL/PASSWORD
├── vite.config.ts                      # plugin sveltekit() (adapter, preprocess, remoteFunctions),
│                                       # ssr.noExternal ['@teggrouter/db'], projets Vitest
└── package.json                        # script "create-admin": "bun run scripts/create-admin.ts"
```

Il n'y a **pas de `svelte.config.js`** : toute la configuration SvelteKit est passée en options du plugin `sveltekit()` dans `vite.config.ts` (voir §3).

### `packages/db` — schéma partagé

```
packages/db/
├── src/
│   ├── index.ts                        # createDb(url), migrationsFolder, ré-export du schéma
│   ├── schema.ts                       # point d'entrée unique : réexporte auth.schema + schema/*
│   ├── auth.schema.ts                  # GÉNÉRÉ par `bun run auth:schema` depuis apps/web
│   └── schema/                         # tables métier (§5)
│       ├── columns.ts                  # helpers credits() = numeric(20,6), tstz() = timestamptz
│       ├── billing.ts                   # billing_pricing (grilles versionnées, append-only)
│       ├── credits.ts                  # user_billing, credit_purchases, credit_adjustments
│       ├── usage.ts                    # usage_events, litellm_keys
│       ├── models.ts                   # models, model_docs, provider_health_checks
│       ├── support.ts                  # support_tickets, support_messages, support_attachments
│       └── notifications.ts            # user_notifications, system_messages
├── migrations/                         # sortie drizzle-kit, lue sur disque au runtime
├── drizzle.config.ts
└── package.json                        # scripts db:generate / db:migrate / db:push / db:studio
```

### `apps/ingestion` — service d'ingestion (ElysiaJS + Bun)

```
apps/ingestion/
├── src/
│   ├── index.ts                        # serveur Elysia : serve() Inngest, webhook DodoPayments, /health
│   ├── env.ts                          # validation Zod de Bun.env (pas de $app/env hors Vite, §3)
│   ├── inngest/                        # functions : sync-usage-events, process-payment, record-failed-payment,
│   │                                   #   check-low-balance-and-notify, notify-support-telegram,
│   │                                   #   check-provider-health (cron), reconcile-spend-logs
│   └── db.ts                           # createDb(Bun.env.DATABASE_URL)
└── package.json
```

Note : le catalogue de modèles (`/models`, `/models/[slug]`) et les docs d'intégration restent publics, sous `(marketing)`.

## 5. Modèle de données (Drizzle — vue d'ensemble)

> `packages/db/src/schema.ts` est le point d'entrée unique : il réexporte `auth.schema.ts` (généré) et les cinq modules de `packages/db/src/schema/` (`credits`, `usage`, `models`, `support`, `notifications`). Migrations dans `packages/db/migrations`, partagées par les deux services. `columns.ts` y centralise les deux helpers de colonne — `credits()` (`numeric(20, 6)`) et `tstz()` (`timestamptz`).

**Le solde est une valeur mutable, pas une somme.** Il n'y a pas de journal `credit_ledger` : `user_billing.balance` est incrémenté et décrémenté directement, et chaque type de mouvement est enregistré dans sa propre table typée (`credit_purchases`, `credit_adjustments`, `usage_events`). Conséquence : plus de double source de vérité ni de réconciliation, et l'historique unifié du §7.2 se construit par un `UNION` sur ces tables. L'invariant reste vérifiable hors chemin chaud en comparant `balance` à la somme des mouvements.

- **user** (table better-auth, nom **singulier** — étendue par les plugins `admin`/`twoFactor`) — porte `role` (`user`/`moderator`/`admin`), `banned`/`ban_reason`/`ban_expires`, `two_factor_enabled`, et `marketing_opt_in` (booléen, défaut `false`). Ce dernier est le **seul** champ déclaré via `user.additionalFields` dans `auth.ts` : un `additionalField` ne peut pas exprimer une précision `numeric`, donc le solde ne peut pas y vivre. **Ne jamais éditer `auth.schema.ts` à la main** — `bunx auth generate` le réécrit intégralement. Et poser `input: false` sur tout champ appartenant au serveur : la valeur par défaut est `true`, ce qui rend le champ écrivable via l'API
- **user_billing** — `user_id` (PK, FK `user`, cascade), `balance` (`numeric(20, 6)`, défaut `0`), `last_purchase_credits` (nullable — crédits du dernier achat réussi, base du seuil du §8.6 ; `null` = jamais d'achat, donc pas d'alerte), `low_balance_alert_sent_at` (nullable, remis à `null` à chaque achat réussi), `updated_at`. **Toute écriture doit être `SET balance = balance ± $1`** : lire puis réécrire depuis l'application perd une mise à jour dès que deux requêtes du même utilisateur se croisent
- **litellm_keys** — `id`, `user_id` (cascade), `litellm_key_id` (**unique**, sert à révoquer via l'API admin), `name`, `key_prefix`, `last_used_at`, `revoked_at`, `created_at`. La clé en clair n'est **jamais** stockée : LiteLLM ne la renvoie qu'une fois
- **credit_purchases** — `id`, `user_id` (nullable, `set null`), `dodo_payment_id` (**unique** — les webhooks sont livrés *at-least-once*, sans cette contrainte un rejeu crédite deux fois), `amount_cents`, `credits_granted` (> 0), `status` (`pending`/`succeeded`/`failed`), `created_at`, `completed_at`
- **credit_adjustments** — `id`, `user_id` (nullable, `set null`), `amount` (signé, ≠ 0), `label` (`gift`/`bonus`/`reconciliation`/`correction`), `reason` (obligatoire), `created_by`, `created_at`
- **usage_events** — `id` (`bigserial` : table la plus volumineuse, clé monotone pour la localité d'index), `user_id` (nullable, `set null`), `litellm_key_id`, `model`, `prompt_tokens`, `completion_tokens`, `total_tokens` (l'assiette facturable — entrée + sortie + outils, pas le total annoncé par le fournisseur, §8.1bis), `cost_credits` (nullable), `latency_ms`, `ttft_ms`, `status` (`success`/`incomplete`/`error`/`timeout` — `incomplete` facturé comme un succès, §8.1bis), `request_id` (**unique** — Inngest réessaie ses functions, sans cette contrainte un rejeu débite deux fois ; c'est aussi la seule clé d'idempotence, plus de pointeur vers un log de prompt puisque rien n'en est archivé, §8.7), `pricing_id` (nullable, `set null` → `billing_pricing`), `created_at`. `pricing_id` enregistre **quelle version de grille a produit `cost_credits`** : sans lui, un débit cesse d'être explicable au premier reprix — la ligne dit 16 crédits, la grille en vigueur en dit 18, et rien ne rappelle que les deux étaient justes au moment où elles ont été écrites
- ~~**model_health_checks**~~ — **droppée (Étape 5, migration `0005_drop_model_health_checks`)**. `models.remote.ts` et `admin-models.remote.ts` lisent désormais l'uptime et la performance depuis `usage_events` (§8.1ter) : `answered = BILLED_STATUSES` sur la fenêtre de 30 jours, latence en `percentile_cont(...)::int` calculé en SQL. Un `DROP TABLE ... CASCADE` pur, sans invite de renommage — les deux scripts de seed ne l'alimentaient déjà plus depuis l'Étape 5bis.
- **provider_health_checks** — `id` (`bigserial`), `checked_at`, `is_available` (bool), `latency_ms`, **sans `model_slug`** — parce que le §8.1ter supprime les sondes par modèle, qui coûtaient une requête d'inférence facturée à chaque passage, et les remplace par un contrôle global du fournisseur (`GET PROVIDER_HEALTH_URL`, gratuit) plus un uptime dérivé de `usage_events`. Existe déjà en base ; alimentée à partir de l'Étape 6, quand le cron `check-provider-health` du service d'ingestion tourne.
- **provider_model_snapshots** — `id` (`bigserial`), `checked_at`, `model_ids` (`jsonb`, tableau trié des ids texte du fournisseur ayant `capabilities` incluant `responses`). Append-only comme `billing_pricing` ; « dernière » = `order by checked_at desc limit 1`. Alimentée par le cron `check-provider-catalogue` (§8.4) toutes les trois jours — gratuit, un seul `GET {PROVIDER_API_BASE}/models`, jamais d'inférence. N'entraîne aucune écriture dans `models` : un id apparu ou disparu déclenche une alerte Telegram, pas une ligne automatique — ajouter un modèle reste une décision humaine (famille, fiche, tarif).
- **models** — `slug` (PK), `litellm_model_name` (**le raccord vers le proxy** : sans colonne explicite, la correspondance repose sur une convention de nommage et les deux catalogues divergent — égale `slug` partout dans le seed, §8.1), `display_name`, `provider`, `family` (`text`, CHECK sur les cinq familles), `description` (résumé court), `context_length`, `reference_docs` (JSONB), `pricing_note`, `doc_url`, `coding_tool_integration_notes`, `is_active`, `is_available`, `api_surfaces` (JSONB, tableau parmi `chat_completions`/`responses`/`messages`, défaut les trois), `sort_order`, `released_at`, `created_at`, `updated_at`

  **`is_active` et `is_available` sont deux choses différentes et doivent le rester.** `is_active` dit *publié au catalogue* — une décision commerciale. `is_available` dit *opérationnel en ce moment* — un constat technique, posé à la main depuis le back-office (§7.3). Les confondre ferait disparaître du catalogue un modèle temporairement en panne, et celui qui l'appelait depuis son éditeur n'aurait aucune explication ; séparés, il reste visible et marqué indisponible

  **`family` et `api_surfaces` existent depuis l'Étape 5bis**, résolvant l'incertitude qui figurait ici : les cinq familles (claude, gpt, qwen, deepseek, glm) sont désormais une colonne, pas une convention de nommage sur `provider` ; et `api_surfaces` dit quelles des trois surfaces du §8.1 un modèle sert, avec les trois par défaut puisque LiteLLM traduit entre elles. Ni l'une ni l'autre colonne n'est un enum Postgres : `text`/`jsonb` + `CHECK` dérivés des constantes `MODEL_FAMILIES`/`API_SURFACES` de `@teggrouter/shared`, pour que la seule source de vérité soit le tuple TypeScript. `MODEL_FAMILIES` garde cinq valeurs possibles, mais **le seed n'en peuple que deux** (`claude`, `gpt`) — mesuré au §8.1 : `qwen`, `deepseek` et `glm` n'existent pas chez le fournisseur mesuré, et rester dans le CHECK ne coûte rien en attendant un fournisseur qui les servirait.

- **model_docs** — `model_slug` (FK), `content_md` (texte markdown, rendu via §8.10), `updated_at`, `updated_by`
- **support_tickets** — `id`, `user_id` (cascade), `subject`, `status` (`open`/`pending`/`closed`), `assigned_to` (nullable, `set null` — assigné au premier membre du staff qui répond via `replyToTicket`, réassignable par un admin), `escalated_at` (nullable — l'action « Signaler à un admin » du modérateur, §6.2), `created_at`, `updated_at`
- **support_messages** — `id`, `ticket_id` (cascade), `author_type` (`user`/`staff`), `author_id` (nullable, `set null` : un compte supprimé laisse le fil lisible), `body`, `created_at`
- **support_attachments** — `id`, `message_id` (cascade), `r2_key` (**unique**, clé de l'objet R2), `filename`, `content_type`, `size_bytes`, `created_at`
- **billing_pricing** — `id`, `cauris_per_usd`, `cost_tiers` (JSONB), `sale_tiers` (JSONB), `note` (obligatoire), `created_by` (`set null`), `created_at`. **Append-only : la ligne la plus récente fait foi, aucune n'est jamais modifiée.** Écraser une grille en place rendrait inexplicables tous les débits déjà pointés dessus par `usage_events.pricing_id`. Les deux listes de tranches sont du JSONB et non des tables filles parce qu'une grille est une *valeur* — toujours lue entière, toujours écrite entière, jamais interrogée tranche par tranche ; l'éclater en lignes achèterait des clés étrangères qu'on ne suit jamais au prix d'un ordre à rétablir à chaque lecture. 🔒 `cauris_per_usd` et `cost_tiers` sont ce que **nous** payons : seul `admin-billing.remote.ts` lit cette table, derrière `requireAdminActor()`
- **system_messages** — `id`, `kind` (`banner`/`popup`), `variant` (`info`/`warning`/`critical`), `title`, `body`, `is_active`, `starts_at`, `ends_at`, `created_by`, `created_at`. Global, donc **pas de `user_id`** — à distinguer d'une annonce, qui est personnelle et atterrit dans la cloche (§8.13). La table est écrite et lue des deux côtés : `(admin)/admin/system-messages` la gère (§7.3), `routes/+layout.svelte` la lit — `SystemBanner` au-dessus de chaque page, `PromoPopup` une fois par visiteur, pour les visiteurs anonymes comme pour les comptes connectés. La query publique n'est pas gardée et n'a pas à l'être : sa projection ne rend que les quatre colonnes affichées et ne retourne qu'une ligne active **et** dans sa fenêtre, si bien qu'une maintenance programmée pour une date non annoncée ne se lit pas depuis cet endpoint avant l'heure
- **user_notifications** — `id`, `user_id`, `type` (`credit_adjustment`/`purchase_confirmation`/`announcement`), `title`, `body`, `related_id`, `read_at` (nullable), `created_at` — alimente la cloche de notifications de l'utilisateur ; couvre les ajustements de crédit, les confirmations de recharge, et les annonces diffusées par un admin (`sendAnnouncement`)

> **Note sur le calcul du coût en crédits** (rappel) : le coût se calcule chez nous, depuis le total de tokens de la requête appliqué à la grille en vigueur (§8.1bis). Il n'y a aucun champ de coût à lire dans la réponse du fournisseur. `cost_credits` reste `null` quand la requête a échoué — elle n'est alors pas facturée par le fournisseur non plus — ou quand sa tranche n'a pas pu être résolue, cas laissé à un humain plutôt que deviné.

> **Note sur l'ajustement manuel de crédit** : **raison obligatoire** et **libellé** parmi `gift`/`bonus`/`reconciliation`/`correction` — affiché dans l'historique de l'utilisateur sous ce libellé (« Cadeau », « Bonus », « Réconciliation », « Correction »), pas comme un achat. L'utilisateur est notifié **dans la plateforme** (`user_notifications`), pas par e-mail. Le montant est **signé** : la règle « additif uniquement » protégeait un solde recalculé depuis un journal ; sans recalcul possible, une sur-créditation doit pouvoir être corrigée à la baisse, sinon elle est définitive.

**Colonnes de crédits en `numeric(20, 6)`, jamais `float`** — vérifié en base : `100 - 0.15 - 0.4 - 0.3` donne `99.150000` en `numeric` contre `99.14999999999999` en `double precision`. Drizzle renvoie un `numeric` sous forme de chaîne : l'arithmétique se fait en SQL ou via `decimal.js`, jamais dans un `number` JS.

Le débit d'usage (`balance` et insertion `usage_events`) se fait dans une même transaction, uniquement quand `status in ('success', 'incomplete')` (§8.1bis — `incomplete` débité comme un succès) — pas de hold, ce qui reflète leur propre fonctionnement : ils vérifient un minimum avant de démarrer, pas une réservation. **Cette écriture-là reste réservée au service d'ingestion.** Exception explicite et volontaire : `addCreditAdjustment` écrit `credit_adjustments` et met à jour `balance` directement depuis `admin-users.remote.ts` côté SvelteKit — ce n'est ni un webhook ni un traitement asynchrone, mais une action admin authentifiée et synchrone, donc sans contradiction avec le principe du §2.

**Horodatages** : `timestamptz` sur toutes nos tables. Les quatre tables better-auth restent en `timestamp` sans fuseau — leur fichier est généré et ce choix ne nous appartient pas. Hétérogénéité assumée : du `timestamp` sans fuseau sur des données de facturation est un problème bien pire.

**Relations Drizzle** : nos tables déclarent leurs `relations()` **vers** `user`, jamais l'inverse. Déclarer un second `relations(user, …)` écraserait le `userRelations` généré — Drizzle indexe les configurations par table — et désactiverait silencieusement l'optimisation `joins: true` du §8.11. Une jointure depuis `user` s'écrit explicitement.

## 6. Authentification

### 6.1 Utilisateurs standards
- **Deux méthodes : email + mot de passe, et Google OAuth quand il est configuré.** L'inscription par email est ouverte (`/signup`), ce qui permet d'exploiter la plateforme sans dépendre des identifiants Google. Google apparaît en plus dès que `GOOGLE_CLIENT_ID`/`SECRET` existent, sinon la page n'en parle pas.
- `hooks.server.ts` : session + check `banned` → `/banned`.
- **Vérifié avant d'ouvrir l'inscription** : `role` et `banned` ne sont pas renseignables depuis le corps d'une requête. `role` est refusé explicitement (`FIELD_NOT_ALLOWED`) à l'inscription comme à `update-user` ; `banned` n'est pas accepté comme champ du tout. Un compte banni ne peut pas se débannir.
- Le consentement marketing se demande à l'inscription, **case décochée**, et reste modifiable dans les réglages. `(app)/settings` permet aussi de **changer son mot de passe** (ancien exigé, autres sessions révoquées) — ce qui ne remplace pas la réinitialisation ci-dessous, qui sert précisément quand l'ancien n'est plus connu.
- **Réinitialisation et vérification d'adresse fonctionnent sans Resend** : l'adaptateur `lib/server/email` a un driver local qui **écrit le message dans un fichier** (`LOCAL_MAIL_DIR`, `.mail/` par défaut) au lieu de l'envoyer. Un lien de réinitialisation qui défile dans un terminal est un lien inutilisable — le fichier est ce qui rend le parcours praticable, et testable de bout en bout.
  - **Réinitialisation** : `/forgot-password` → `/reset-password?token=…`. La réponse est **identique pour une adresse connue et inconnue**, et `advanced.backgroundTasks.handler` est configuré pour que les deux branches coûtent le même temps — sans lui, `sendResetPassword` est attendu dans un cas et pas dans l'autre, et l'écart se mesure. Jeton à usage unique, 1 h, sessions révoquées. Fonctionne aussi pour un compte staff, ce qui est la seule voie de retour d'un admin qui a perdu son mot de passe.
  - **Vérification d'adresse** : envoyée à l'inscription. `requireEmailVerification` reste **volontairement désactivé** — l'imposer pendant que le courrier part dans un fichier enfermerait dehors un compte qui vient peut-être de payer. À rebasculer le jour où `RESEND_API_KEY` existe, en retestant les deux branches de l'inscription.
  - ⚠️ **Asymétrie assumée** : `/signup` répond toujours `USER_ALREADY_EXISTS`, donc l'inscription reste un oracle d'existence de compte pour la même liste d'adresses que `/forgot-password` refuse de confirmer. C'est `requireEmailVerification` qui ferme aussi cette porte — les deux décisions sont la même décision.
- Le contrôle d'accès est défini dans `apps/web/src/lib/server/permissions.ts` — `moderator` n'existe pas par défaut, il faut le déclarer via `createAccessControl` et le passer au plugin `admin` (`ac` + `roles`). Poser `input: false` sur `role` : sans cela il est renseignable depuis le corps d'une requête API.

### 6.2 Staff (admin & modérateur)
- Connexion par **email + mot de passe**, réservée à `role ∈ {"admin", "moderator"}`.
- **2FA/TOTP obligatoire pour les deux rôles** (pas seulement admin) — accès à des données utilisateur sensibles (solde, usage) dans les deux cas, la même exigence de sécurité s'applique.
- **Garde d'accès à deux niveaux** :
  - `(admin)/+layout.server.ts` : `role ∈ {"admin", "moderator"}`, sinon redirect.
  - Sous-gardes par section : `(admin)/admin/support/*` accessible aux deux rôles ; `(admin)/admin/models` accessible en **lecture** aux deux, en **édition** (`/edit`, toggle actif/inactif) réservé à `admin` ; `(admin)/admin/users`, `/payments`, `/stats`, `/announcements`, `/system-messages` réservés à `admin` uniquement.
  - **Implémentation** : un groupe de routes `(dash)/(admin-only)/` porte un `+layout.server.ts` qui répond **404** si le rôle n'est pas `admin`, et `models/[slug]/edit/+page.server.ts` fait de même pour le seul sous-arbre d'édition. Sans ce niveau, la règle ne vivait que dans les remote functions : un modérateur tapant l'URL obtenait la page entière — titre, chapô décrivant des pouvoirs qu'il n'a pas, filtres, tableaux vides — puis une requête en échec. **Le refus doit précéder la description de la capacité, pas la suivre.** `/admin/settings/security` reste ouvert aux deux rôles, contrairement à la lettre du §7.3 : la 2FA y est obligatoire pour tout le staff, donc la garde du layout y redirige les deux rôles.
- **Périmètre exact du rôle `moderator`** : répondre aux tickets support qui lui sont assignés ou ouverts, consulter — **uniquement pour l'utilisateur du ticket en cours** — ses informations de profil, le détail de son usage, et son solde actuel ; consulter (lecture seule) la liste des modèles disponibles. Rien d'autre (pas d'accès à la liste globale des utilisateurs, aux paiements, aux stats globales, aux réglages, aux annonces). **Aucune capacité de bannissement** : en cas d'abus flagrant détecté en support, le modérateur **escalade systématiquement vers un admin** (action « Signaler à un admin » sur le ticket, plutôt qu'un ban direct).
- L'admin peut également répondre aux tickets support (accès complet, superset du modérateur).
- **Changement de mot de passe** : `authClient.changePassword` (soi-même) ou `authClient.admin.setUserPassword` (un admin réinitialisant le mot de passe d'un autre membre du staff) — réservé à `admin`.

## 7. Détail de toutes les pages

### 7.1 Pages publiques (`(marketing)`)
| Route | Contenu |
|---|---|
| `/` | Accueil |
| `/pricing` | Forfaits, crédits par dollar, **la grille de tranches**, lien politique de remboursement. **Aucun tarif au token** — ni tableau « coût par million de tokens », ni colonnes Input/Output : le prix ne dépend que de la tranche où tombe le total de tokens, et afficher une proportionnalité au token annoncerait une facturation qui n'existe pas. C'est aussi la page qui porte l'argument de la tranche (§1) : une requête de 90 000 tokens coûte le prix d'une de 15 000. **Construit (Étape 5)** : `pricing.remote.ts` (`getSaleGrid`, seul lecteur public de `latestSaleGrid` — jamais `cauris_per_usd` ni `cost_tiers`), attendue directement (pas de frontière `pending`, §9) puis rendue dans un `<Table>` de tranches ; FAQ intégrée « Can prices change? Yes, including for credits you already hold » |
| `/refund-policy` | Aucun remboursement possible |
| `/terms` | CGU/CGV, rédigées sous une juridiction internationale (aucun pays spécifié). Deux clauses sont des **engagements contractuels** et se rédigent au mot près, pas à la formulation approchante : **(1)** le débit porte sur **la grille de tranches teggrouter en vigueur** appliquée au total de tokens de la requête, jamais sur un montant rapporté par un tiers ; **(2) pas de grand-père** — un reprix s'applique aux crédits déjà détenus, les CGV le disent franchement et le préavis passe par la cloche. Figer la grille par achat transformerait le solde en pile de lots FIFO et contredirait le « solde mutable, pas une somme » du §5. **Construit (Étape 5)**, les deux clauses au mot près |
| `/privacy` | Politique de confidentialité + mentions légales (RGPD), même approche de juridiction internationale — mentionne les droits de suppression de compte et d'export de données. **Construit (Étape 5)** : la clause d'entraînement est réécrite pour ne plus engager le fournisseur amont en son nom (§8.7 — sa politique de rétention/entraînement n'a jamais été obtenue par écrit) ; elle porte désormais exclusivement sur ce que teggrouter fait, à savoir rien — aucun stockage de prompt ou de réponse, nulle part, donc pas de fenêtre de rétention à annoncer |
| `/fair-use-policy` | Politique de fair use (pas de liste de contenus interdits — usage raisonnable de la plateforme). **Construit (Étape 5)** : la clause d'archivage à 90 jours (§8.7, décision inversée) est retirée — rien n'est archivé, un signalement s'instruit depuis `usage_events` et ce que le rapporteur fournit |
| `/faq` | Questions fréquentes. « Comment une requête est-elle facturée ? » expose la grille de tranches et son assiette (§8.1bis) — total de tokens, tranche, prix fixe. **Construit (Étape 5)** : la réponse sur l'entraînement porte désormais uniquement sur teggrouter (« nous ne stockons rien, donc rien à entraîner dessus ») — la version qui engageait le fournisseur amont en son nom sans sa politique écrite (§8.7) a été retirée plutôt que publiée sur la foi d'une hypothèse |
| `/models` | Catalogue façon OpenRouter. **Construit (Étape 5)** : filtre par famille (`MODEL_FAMILIES`), badge « Unavailable » quand `models.is_available` est faux, `getModel` désormais projeté (§ note plus bas) |
| `/models/[slug]` | Fiche modèle : description longue rendue depuis `model_docs.content_md` (markdown, gabarit prérempli), puis onglets Pricing (note + docs de référence), Uptime, Performance, Integration. **L'onglet Uptime se calcule depuis `usage_events`, pas depuis une sonde** (§8.1ter) : la page doit le dire, parce qu'un uptime mesuré sur le trafic réel ne veut pas dire la même chose qu'un uptime mesuré par sondage, et qu'un modèle sans trafic affiche « Not measured » plutôt que 100 %. L'onglet Pricing affiche **la grille de tranches** et la `pricing_note` du modèle — jamais un prix au token, jamais un montant rapporté par le fournisseur. **Construit (Étape 5)** : `getModelUptime`/`getModelPerformance` (`models.remote.ts`) lisent `usage_events` — `answered = BILLED_STATUSES`, `percentile_cont(...)::int` calculé en SQL pour la latence, jamais post-traité côté serveur ; `model_health_checks` est droppée (migration `0005_drop_model_health_checks`). L'onglet Integration liste les **trois endpoints** (`API_SURFACE_PATHS`) filtrés à `models.api_surfaces`, avec un badge « Native » sur `FAMILY_NATIVE_SURFACE[family]` |
| `/docs/integrations` | Index des outils — priorité MVP : **Codex, Cursor, Zed** en premier, puis les autres |
| `/docs/integrations/[tool]` | Guide par outil |

> **Règle transverse à toute surface publique.** Aucune page, aucun onglet, aucune `pricing_note`
> et aucun texte d'interface n'annonce un prix au token, ni une facturation « au montant rapporté
> par le fournisseur ». Le prix d'une requête est la valeur de sa tranche (§8.1bis), et l'absence
> d'un coût fournisseur n'est jamais un motif de non-débit. Une seule phrase oubliée contredit la
> grille depuis une page publique : la reprise du texte déjà en ligne est donc suivie comme une
> étape à part entière, avec son inventaire fichier par fichier — **Étape 5ter**, Partie III.

### 7.2 Zone utilisateur
| Route | Contenu |
|---|---|
| `(auth)/login` | Email + mot de passe, et Google quand il est configuré (§6.1) |
| `(auth)/signup` | Inscription par email, consentement marketing décoché par défaut |
| `(auth)/forgot-password` | Demande de réinitialisation — réponse identique pour une adresse connue ou inconnue |
| `(auth)/reset-password` | Consommation du jeton, usage unique, 1 h, sessions révoquées |
| `(auth)/verify-email` | Retour du lien de vérification d'adresse. `requireEmailVerification` reste désactivé (§6.1), donc la page confirme sans conditionner l'accès |
| `(app)/dashboard` | Solde, activité, raccourcis |
| `(app)/credits` | Solde + historique **unifié** (achats DodoPayments et ajustements admin libellés cadeau/bonus/réconciliation) |
| `(app)/credits/buy` | Achat, rappel politique de remboursement |
| `(app)/usage` | Usage personnel filtrable. Le chapô nomme la source des chiffres : **la grille de tranches teggrouter appliquée au total de tokens de chaque requête**, et non la comptabilité du fournisseur. **Report assumé** : la table garde les colonnes Tokens et Crédits côte à côte sans colonne Tranche, alors que leur rapport varie de 1 à 10 au sein d'une même tranche. C'est un motif de ticket support connu et accepté, pas un oubli |
| `(app)/api-keys` | Gestion des clés |
| `(app)/settings` | Opt-in e-mails marketing (`marketing_opt_in`), suppression de compte en libre-service (révocation des clés LiteLLM, crédits restants forfaités — pas de remboursement), lien vers le support pour une demande d'export de données |
| `(app)/support` | Tickets — l'utilisateur écrit, le staff répond depuis `(admin)` |
| `(app)/support/[ticketId]` | Fil de discussion |
| `/banned` | Compte suspendu |

La cloche de notifications (ajustements de crédit, confirmations de recharge, annonces) est globale, affichée dans le layout `(app)` pour tout utilisateur connecté.

### 7.3 Zone admin/modération
| Route | Accès | Contenu |
|---|---|---|
| `(admin)/admin/login` | tous les rôles staff | Email + mot de passe + TOTP |
| `(admin)/admin` | admin, moderator | Vue d'ensemble adaptée au rôle |
| `(admin)/admin/support` | admin, moderator | Liste des tickets (filtrable par statut/assignation) |
| `(admin)/admin/support/[ticketId]` | admin, moderator | Fil de discussion, réponse, panneau contextuel du profil de l'utilisateur du ticket (infos compte, solde, breakdown d'usage), et action « Signaler à un admin » pour le modérateur |
| `(admin)/admin/announcements` | admin | Diffusion d'une notification in-app (`sendAnnouncement`) à tous les utilisateurs ou à une sélection |
| `(admin)/admin/users` | admin | Liste complète des utilisateurs |
| `(admin)/admin/users/[userId]` | admin | Détail utilisateur, ban/unban, ajustement de crédit (additif, raison + libellé obligatoires), export des données (`exportUserData`) en réponse à une demande RGPD reçue par ticket support |
| `(admin)/admin/payments` | admin | Liste des paiements |
| `(admin)/admin/stats` | admin | Stats globales |
| `(admin)/admin/models` | admin (édition), moderator (lecture) | Liste des modèles, et **deux bascules distinctes** (admin) : `is_active` (publié au catalogue) et `is_available` (opérationnel en ce moment). L'écran doit les distinguer sans ambiguïté — elles n'ont ni la même cause ni le même effet, et les intervertir retire un modèle du catalogue au lieu de le signaler en panne. **Construit (Étape 5)** : `ModelToggleRow` porte désormais deux `<form>` distincts (`setModelActive`, `setModelAvailable`), chacun avec sa propre note au-dessus de la table ; l'éditeur (`/admin/models/[slug]/edit`) gagne une section « Family & API surfaces » (`ModelSurfacesEditForm` + `saveModelSurfaces`) ; l'availability de la table lit `usage_events` (§8.1ter), et non plus `model_health_checks` |
| `(admin)/admin/models/[slug]/edit` | admin | Éditeur de fiche modèle : textarea markdown (prérempli avec `model-doc-template.md` à la création) + prévisualisation en direct |
| `(admin)/admin/system-messages` | admin | Bannière/popup globale (`system_messages`) — **treizième route, hors de la liste d'origine** : le §5 notait que la table existait sans écran, donc `SystemBanner`/`PromoPopup` affichaient une table que personne ne pouvait remplir. L'écran existe et le rendu public aussi (`SystemBanner`/`PromoPopup` dans le layout racine), ce que la page annonce avant chaque activation plutôt qu'après |
| `(admin)/admin/billing` | admin | **Quatorzième route. Construit (Étape 4)** : `admin-billing.remote.ts` (`getBillingPolicy`, `applyBillingPolicy`) + `BillingEvaluator.svelte`. Deux sections en lecture (la grille en vigueur, avec la date et la note de son application ; l'historique des vingt versions précédentes) puis le brouillon : saisie du taux cauri/$ et de la grille de coûts fournisseur, marge visée (client uniquement — un champ local, pas un champ soumis ; défaut **45 %**, pas davantage), un bouton *Recommend sale grid* qui appelle `recommendSaleTiers` sur les valeurs live des champs puis reste éditable ligne par ligne, avec recalcul à chaque frappe via `evaluate()` — **la même fonction, le même import**, appelée côté client sur les champs du formulaire et revalidée côté serveur sur ce qui est effectivement soumis, jamais faite confiance au `valid: true` du navigateur. Affiche par tranche le coût retenu, le seuil de rentabilité, la marge sur chacun des trois forfaits et les **cauris par crédit** ; globalement la marge la plus fine, la réserve de cauris à tenir pour les crédits en circulation (somme de `user_billing.balance`) et le montant retirable en sécurité. **Appliquer** écrit une nouvelle version de `billing_pricing` (append-only, jamais de update) après une phrase de confirmation tapée (« reprice every balance », pas une case à cocher qu'on coche sans lire) ; si la grille de vente a changé, diffuse une notification `announcement` à tout compte non banni — c'est le préavis que `/terms` promet pour l'absence de grand-père (§5, §7.1). Admin strictement — un modérateur n'approche jamais le taux d'achat, et `getBillingPolicy`/`applyBillingPolicy` appellent `requireAdminActor()` chacune, pas seulement la garde de route |
| `(admin)/admin/settings/security` | admin **et modérateur** | Mot de passe (`changePassword`, sessions tierces révoquées) et TOTP. Ouvert aux deux rôles parce que la 2FA est obligatoire pour les deux et que la garde du layout y redirige. La réinitialisation du mot de passe d'un *autre* membre du staff se fait depuis `/admin/staff`, pas ici |
| `(admin)/admin/staff` | admin | **Quinzième route.** Liste du staff et réinitialisation du mot de passe d'un modérateur (`admin.setUserPassword`). La capacité tient en trois pièces qui doivent exister ensemble — l'écran, `admin-staff.remote.ts`, et `user: ['set-password']` dans `permissions.ts` : accorder la statement sans l'écran élargirait la surface d'auth pour rien. Un admin ne réinitialise **pas** le mot de passe d'un autre admin (§8.11) : entre pairs c'est de l'usurpation, et `/forgot-password` fonctionne pour un compte staff |

### 7.4 Endpoints HTTP classiques
`api/checkout` et **`api/auth/[...all]/+server.ts`**.

> ⚠️ **`api/auth/[...all]/+server.ts` n'est pas optionnelle.** `svelteKitHandler` semble déjà couvrir `/api/auth/*`, mais cela ne se vérifie **qu'en développement** : dans un build de production, tous ces chemins répondent **404** — inscription, connexion et lecture de session tombent au premier déploiement. La route explicite se comporte identiquement dans les deux environnements, ce qui est la seule propriété qui compte. `hooks.server.ts` ne fait plus que peupler la session.

## 7bis. Composants (par domaine)

Inventaire réel, et non la décomposition envisagée avant la construction — voir la note plus bas
pour ce qui a été volontairement replié. Chaque composant de `ui/` est accompagné de sa story.

- **`ui/`** : `Button`, `Dialog`, `Popover`, `Table`, `Badge`, `Toast` (plus `toasts.svelte.ts`, le
  magasin en runes qui les pilote), `Pagination`, `DateRangePicker`, `Skeleton`, `Tabs`
- **`layout/`** : `Navbar`, `AppNav`, `NavLink`, `Logo`, `UserMenu`, `ThemeToggle`, `Footer`,
  `SystemBanner`, `PromoPopup`, `AdminSidebar` (items visibles selon le rôle)
- **`auth/`** : `AuthForm` — un seul formulaire pour connexion, inscription, demande de
  réinitialisation et changement de mot de passe. Il porte notamment la branche `429`, sans
  laquelle un refus pour cause de débit s'affiche comme un mauvais mot de passe
- **`legal/`** : `LegalPage` — gabarit commun aux cinq pages juridiques, porteur du bandeau
  « draft — not reviewed by counsel »
- **`credits/`** : `BalanceCard`, `BalanceHistoryTable` (achats + ajustements unifiés), `PurchaseStatusBanner` (Étape 3.5 — poll `getPurchaseStatus` après un retour de checkout Dodo, jusqu'à 60 s)
- **`usage/`** : `UsageChart`, `UsageFilterBar`, `UsageSummary`, `UsageTable`
- **`models/`** : `ModelDetail`, `ModelPricingTab`, `ModelUptimeTab`, `ModelPerformanceTab`,
  `ModelIntegrationTab`
- **`integrations/`** : `ConfigSnippet`
- **`api-keys/`** : `ApiKeyTable`, `RevealedKey` (le secret montré une fois et jamais restocké)
- **`support/`** : `TicketList`, `TicketThread`, `TicketStatusBadge`, `MessageComposer`,
  `AttachmentUploader`, `AttachmentList` — partagés entre `(app)` et `(admin)`
- **`notifications/`** : `NotificationBell`, `NotificationList`, `NotificationItem`
- **`settings/`** : `MarketingOptInToggle`, `ChangePasswordForm`, `DeleteAccountDialog`
- **`admin/`** : `UserTable`, `UserDetailPanel`, `StaffTable`, `ResetStaffPasswordDialog`,
  `PaymentsTable`, `GlobalStatsCards`, `OverviewStats`, `QueueSummary`, `UsageByModelChart`,
  `TopUsersTable`, `ModelToggleRow`, `PricingNoteEditForm`, `ReferenceDocsEditForm`,
  `ModelDocEditor`, `AdminTicketThread`, `TicketContextPanel`, `CreditAdjustmentForm`,
  `ExportUserDataButton`, `AnnouncementComposer`, `SystemMessageForm`, `TotpEnrollDialog`,
  `BillingEvaluator` (Étape 4 — la grille en vigueur, l'historique et le brouillon éditable
  partagent un même snippet `evaluationTable`, pour que « ce qui est appliqué » et « ce que le
  brouillon donnerait » se lisent avec la même table plutôt que deux mises en page qui
  pourraient diverger), `ModelSurfacesEditForm` (Étape 5 — famille en radios, surfaces en cases
  à cocher, `saveModelSurfaces`)

> ⚠️ **Treize composants planifiés ici n'ont jamais été écrits, et c'est une décision, pas un
> oubli.** Le catalogue (`ModelCatalogGrid`, `ModelCard`, `ModelSearchBar`, `ModelDetailHeader`,
> `ModelDescriptionBody`) et les guides d'intégration (`IntegrationsSidebarNav`, `ToolCard`,
> `InstallStep`, `ConfigStep`, `VerifyStep`, `GuidePagerNav`) sont rendus directement par leurs
> pages, avec le `Table` de `ui/` pour la liste dense ; `PackSelector` et `RefundPolicyNotice`
> vivent dans les pages qui les utilisent. Extraire un composant qui n'a qu'un appelant ajoute un
> fichier et une indirection sans rien factoriser.
>
> Un inventaire qui ment envoie chercher des fichiers absents : **quand cette liste et le disque
> divergent, c'est `apps/web/src/lib/components/` qui fait foi**, et c'est la liste qu'on corrige.

## 8. Intégrations externes — détail

### 8.1 LiteLLM (admin API, surfaces et hooks)

Admin API inchangée (`createKey`, `revokeKey`, `updateKeyBudget`, `getKeyInfo`, `listModels`).

**Trois surfaces exposées**, parce que les outils visés ne parlent pas la même : `/v1/responses`
(Codex, nativement), `/v1/chat/completions` (Cursor, Zed, Continue, Cline) et `/v1/messages` pour
les clients Claude natifs. LiteLLM traduit entre elles ; ne servir que Responses réduirait le §7.1
à un seul de ses trois guides prioritaires.

**Résolu par mesure (Étape 5bis)** : le catalogue réel du fournisseur ne couvre que **deux
familles, `claude` et `gpt`** — `qwen`, `deepseek` et `glm` n'existent pas chez ce fournisseur
et sont sortis du seed (`MODEL_FAMILIES` les garde comme valeurs de CHECK valides, pour un
fournisseur futur qui les servirait). Les deux familles présentes routent correctement sur les
**trois surfaces** sous l'hypothèse `openai/<slug>` : les six combinaisons famille × surface
testées atteignent toutes le fournisseur réel et reçoivent une erreur structurée de sa part
(402 solde, ou 503 le modèle étant `temporarily_unavailable` chez lui à l'heure du test) —
jamais une erreur de routage (400/404) côté LiteLLM. Aucune correction de `config.yaml` n'a
donc été nécessaire.

> 🛑 **Le corps d'erreur du fournisseur passe tel quel jusqu'au client final.** Mesuré : un 402
> ou 503 amont traverse LiteLLM sans filtrage et atteint qui a appelé le proxy avec les mots
> exacts du fournisseur. Rien d'alarmant tant que le seul appelant est nous-mêmes en test, mais
> **un vrai utilisateur recevrait la même chose** si son propre appel touchait un cas non
> couvert par `async_pre_call_hook` (ex. notre solde interne dit "ok" mais le compte réel chez
> le fournisseur est à sec). À corrigir avant le go-live : `async_post_call_failure_hook` dans
> `custom_callbacks.py` doit réécrire ces corps en un message générique, pas les laisser passer.

**Résolu par mesure (Étape 5bis, second passage, compte fournisseur approvisionné)** :
`tool_usage` (dont `web_search.num_requests`), `incomplete`, et le mécanisme de détection
utilisable en pratique — voir §8.1bis, qui referme les trois questions ouvertes précédentes.
Reste ouvert : la borne des 10 000 (aucune requête n'a été construite pile sur cette limite
pendant cette session).

> ⚠️ **`gpt-6-astra` refuse les outils sur `/v1/chat/completions`** (400 `Use /v1/responses
> for tools with GPT-6 Astra`), alors que `gpt-5.6-terra` les y accepte sans problème — un
> comportement propre au modèle, pas à la famille ni à la surface en général. Un client qui
> passe des `tools` sur `/v1/chat/completions` pour `gpt-6-astra` spécifiquement recevra cette
> erreur amont telle quelle (voir le 🛑 juste au-dessus). À documenter dans le guide du modèle
> à l'Étape 5ter plutôt qu'à corriger ici — ce n'est pas un bug du proxy.

> ⚠️ **Le guide Codex du §7.1 n'a pas de clé `wire_api`**, et Codex bascule par défaut sur
> `responses` pour un fournisseur personnalisé. C'est le premier guide de la liste et le plus
> susceptible d'être déjà cassé — à vérifier contre un proxy réel avant publication.

**Mapping de noms** : `model_name` (vu du client) et `litellm_params.model` (envoyé au
fournisseur) sont deux champs distincts dans LiteLLM, et `models.litellm_model_name` (§5) est notre
côté du raccord. Décision : **slug = code = nom amont**, `gpt-5.6-luna` partout, affiché
« GPT 5.6 Luna ». L'identité du fournisseur n'est pas un secret — ces modèles sont servis par
beaucoup de revendeurs — mais le taux cauri/$ et la grille de coûts le restent (§8.1bis).

**Deux hooks Python dans le proxy**, seul code non-TypeScript de la plateforme :

- `async_pre_call_hook` — lit le solde avant de router et refuse si rien ne peut être couvert. Le
  fournisseur ne fait qu'un contrôle de minimum, pas de réservation, donc sans ce hook un compte
  presque vide peut déclencher une requête Massive et passer négatif.
- callback de succès — transmet `{request_id, model, input_tokens, output_tokens, tool_usage,
  latency, status}` au service d'ingestion, qui applique la tranche. **Depuis le payload brut**,
  pas depuis l'objet normalisé, pour la raison mesurée au §8.1bis.

**Le hook de solde lit Postgres directement**, avec un timeout court (~250 ms), et **refuse** en
cas d'échec. Pas via le service d'ingestion : le §2 le définit comme le point d'entrée de
l'asynchrone, et y accrocher une lecture synchrone ferait dépendre chaque requête d'inférence d'un
service conçu pour du travail de fond. Refuser est le bon défaut ici — Postgres injoignable veut
dire que la plateforme entière est à terre, personne ne peut même se connecter au site, et servir
de l'inférence dans ce cas revient à la donner sans pouvoir la débiter.

**Format des clés : `sk-tgr_…`.** Le préfixe `sk-` satisfait les outils qui le valident avant même
d'appeler l'API — plusieurs supposent une clé OpenAI — et `tgr_` marque l'origine dans un log ou un
gestionnaire de mots de passe. ⚠️ `lib/config/integrations.ts` annonce `tgr_your_key_here` à deux
endroits : faux dans les deux cas, à corriger à l'Étape 5ter. **Vérifié contre l'image
`ghcr.io/berriai/litellm:v1.102.0`** (§12) : `/key/generate` accepte un paramètre `key` frappé par
l'appelant et le renvoie tel quel — une clé `sk-tgr_<hex>` testée en local est repartie identique,
sans drapeau à poser. `server/litellm/index.ts` (Étape 5ter) mintera donc le secret lui-même, comme
il mint déjà l'alias `tr_<uuid>` (`litellm_key_id`). **Mesuré aussi : `/key/generate` doit
recevoir `user_id` à la création**, sans quoi `standard_logging_object.metadata.user_api_key_user_id`
reste `null` sur toute requête faite avec cette clé — un `/key/generate` qui n'envoie que
`key_alias` (comme testé initialement) laisse ce champ vide côté LiteLLM même si notre propre
table `litellm_keys` a le bon `user_id`.

> 🛑 **Ne jamais poser de `max_budget` sur une clé.** LiteLLM le ferait respecter en dollars
> calculés depuis sa propre table de prix publics, qui ne sait rien des cauris ni des tranches. Des
> requêtes seraient refusées pour un motif que personne ne pourrait relier à un solde teggrouter.
> Le seul contrôle de dépense de la plateforme est le `async_pre_call_hook` ci-dessus.

### 8.1bis Calcul du coût en crédits à chaque requête

**Le coût d'une requête est une fonction en escalier de son nombre total de tokens.** Rien n'est
lu dans la réponse du fournisseur : le montant se calcule.

#### Ce que le fournisseur facture

| Tranche | Total de tokens | Coût |
|---|---|---|
| Express | ≤ 10 000 | 2,7 cauris |
| Étendu | 10 000 – 100 000 | 13 cauris |
| Massive | > 100 000 | 100 cauris |

Taux d'achat : **1 $ = 500 cauris**. 🔒 **Ce taux et cette grille de coûts sont les valeurs les
plus confidentielles de la base.** Elles vivent dans `billing_pricing` (§5), et seul
`admin-billing.remote.ts` les lit, derrière `requireAdminActor()` — jamais un modérateur, jamais
une query publique.

Le fournisseur ne facture que les **requêtes réussies**, et vérifie seulement qu'au moins 1 cauri
est disponible avant de démarrer — un minimum, pas une réservation. Conséquence directe : un
compte presque vide peut déclencher une requête Massive. Le garde-fou est un `async_pre_call_hook`
LiteLLM qui lit le solde avant de router (§8.1).

#### Ce que nous facturons

| Tranche | Prix | Marge 25 $ / 60 $ / 100 $ |
|---|---|---|
| ≤ 10 000 | **3,5 crédits** | 50,6 % / 48,6 % / 47,5 % |
| 10 000 – 100 000 | **16 crédits** | 48,0 % / 45,8 % / **44,8 %** |
| > 100 000 | **125 crédits** | 48,8 % / 46,7 % / 45,6 % |

**La grille calque les tranches du fournisseur.** Règle dure : une tranche de vente ne doit
**jamais** dépasser une borne fournisseur, sinon un prix unique couvre deux coûts différents et
c'est le plus cher qui décide de la rentabilité. Subdiviser en dessous est permis mais n'est pas
fait : subdiviser est un dispositif de capture de marge — la moitié basse devient à peine moins
chère, la moitié haute nettement plus — et la politique est celle des tarifs bas.

Trésorerie : le pire rapport est **0,8125 cauri par crédit** (tranche intermédiaire), donc un
forfait 100 $ engage au pire 27 625 cauris (55,25 $) et laisse **44,75 $ retirables**. La tranche
la plus fine en marge est toujours celle qui fixe la réserve, quelle que soit sa place dans la
grille — ici c'est celle du milieu, ni la moins chère ni la plus chère.

#### L'assiette

```
tokens facturables = input_tokens + output_tokens + Σ tool_usage[*].total_tokens
```

Trois faits, tous porteurs :

1. La tranche se choisit sur **entrée + sortie**, règle publiée par le fournisseur.
2. **Les tokens d'outils comptent**, et ils arrivent dans un bloc `tool_usage` **hors** de `usage`.
   Lire `usage.total_tokens` seul sous-facture toute requête ayant utilisé un outil.
3. Un écart entre le `total_tokens` annoncé par le fournisseur et `input + output` est une
   **alerte**, pas un arrondi : il signifie qu'ils comptent quelque chose que nous ne voyons pas.

> 🛑 **LiteLLM masque ce troisième point**, vérifié dans son code et non supposé.
> `_transform_response_api_usage_to_chat_usage` (`litellm/responses/utils.py`) construit
> `Usage(prompt_tokens=…, completion_tokens=…, total_tokens=prompt_tokens + completion_tokens, …)`
> : il **recalcule** le total et **jette celui du fournisseur**. En aval de LiteLLM la divergence
> est donc invisible. L'assiette doit être calculée depuis le payload brut, pas depuis l'objet
> normalisé.
>
> Deux autres mesures du même code, utiles à connaître : l'agrégation streaming
> (`calculate_total_usage` dans `streaming_handler.py`, `calculate_usage` dans
> `streaming_chunk_builder_utils.py`) reconstruit `Usage` depuis une **liste blanche** et ne
> reporte qu'un seul champ hors-liste, `cost` — tout champ `usage` non standard y disparaît. Le
> chemin Responses, lui, reporte les extras par **liste noire** (`model_extra`), donc les préserve.
> Rien de tout cela ne nous bloque puisque nous ne dépendons d'aucun champ de coût, mais la
> différence de comportement entre les deux chemins est exactement le genre de détail qui aurait
> fait perdre la facturation si nous en avions dépendu.

> **Résolu par mesure (Étape 5bis, second passage)** : le callback reçoit `original_response`,
> le corps brut amont — jamais l'objet converti — mais **seulement sur une requête non
> streamée**. Son *shape* suit l'API amont que LiteLLM a réellement appelée, pas la surface
> cliente : sous l'hypothèse `openai/<slug>`, `/v1/responses` **et** `/v1/messages` appellent
> toutes les deux l'API Responses du fournisseur et reçoivent le même corps « Responses-shaped »
> (une clé `status`), où `tool_usage` (dont `web_search.num_requests`) vit **au niveau racine,
> à côté de `usage`, jamais dedans** — confirmé en forçant une vraie recherche web sur
> `/v1/responses` : `tool_usage.web_search.num_requests` passe de `0` à `1`. `/v1/chat/completions`
> reçoit un corps « Chat Completions-shaped » (clé `choices`) qui **n'a structurellement aucun
> champ `tool_usage`** — et le fournisseur refuse d'ailleurs categoriquement un outil
> `web_search` sur cette surface (400 `Supported values are: 'function' and 'custom'`), donc
> l'angle mort ne peut pas s'y produire pour ce tool-là précisément.
>
> **Sur une requête streamée, `original_response` est inutilisable** — mesuré comme une
> coroutine jamais attendue (`/v1/chat/completions`) ou `None` (`/v1/responses`, y compris en
> plein appel d'outil, alors que le dernier événement SSE contient bel et bien `tool_usage`
> sur le fil). Le filet ne casse pas la facturation elle-même : `standard_logging_object.total_tokens`
> reste correct en streaming (c'est lui qui fixe la tranche), donc le coût réel est toujours
> perçu. Ce qui se perd, c'est la **visibilité** sur `tool_usage`/`web_search.num_requests` —
> `custom_callbacks.py` renvoie `tool_usage_known: false` sur tout appel streamé, avec ou sans
> outil. Tant que la facturation reste au tier sur `total_tokens` (aucun supplément forfaitaire
> par recherche web), ce n'est pas un manque à gagner ; ça le deviendrait le jour où une
> facturation séparée du `num_requests` serait ajoutée.

#### Quand débiter

Débit sur `status in ('success', 'incomplete')` (§ décisions actées : `incomplete` débité comme
un succès), dans la même transaction que l'insertion de `usage_events`, sans hold. `cost_credits`
reste `NULL` quand la requête a échoué, ou quand sa tranche n'a pas pu être résolue — un cas laissé
à un humain plutôt que deviné. `usage_events.pricing_id` enregistre la version de grille qui a
produit le montant, sans quoi un débit devient inexplicable dès le premier reprix.

**Détecter `incomplete`, mesuré (Étape 5bis, second passage) : jamais via
`status_fields.llm_api_status`**, qui vaut `"success"` sur toute requête ayant atteint l'amont,
truncature ou non — confirmé en forçant une troncature réelle sur les trois surfaces. Le signal
correct est dans `original_response`, lu selon son *shape* (voir `_parse_original_response` /
`_map_status` dans `custom_callbacks.py`) : `status == "incomplete"` (Responses-shaped, donc
`/v1/responses` et `/v1/messages`), `choices[0].finish_reason == "length"`
(`/v1/chat/completions`), ou `stop_reason == "max_tokens"` (Anthropic natif, pas encore servi ici).
**Angle mort restant, mesuré et non corrigé** : sur une requête **streamée** vers
`/v1/chat/completions`, aucun champ fiable ne distingue une troncature — `original_response` est
une coroutine jamais attendue, et même
`standard_logging_object["response"]["choices"][0]["finish_reason"]` ment (lu `"stop"` alors que
le fil disait `"length"` — la rédaction de `response` pour `turn_off_message_logging` écrase la
vraie valeur au passage). Sans conséquence sur le montant débité (`incomplete` coûte le même prix
que `success`), mais la trace distincte que promet la décision actée se perd silencieusement pour
ce cas précis ; fermer cet angle mort demanderait d'inspecter le flux SSE lui-même, hors périmètre
de cette session.

#### Questions ouvertes chez le fournisseur

1. **La borne des 10 000** — « au maximum 10 000 » (Express) et « between 10,000 and 100,000 »
   (Étendu) la revendiquent toutes les deux. L'écart vaut 4,8× sur la requête qui s'y trouve.
   Lecture retenue en attendant : borne **haute incluse**, donc 10 000 tokens est Express.
   Toujours ouverte — aucune requête construite pile sur cette limite pendant la session de mesure.

**Résolues par mesure (Étape 5bis, second passage)** :

- **`status: "incomplete"`** — débité comme un succès (décision actée dès le §1, pas remise en
  cause par la mesure), voir la détection ci-dessus.
- **`web_search.num_requests`** — pas un supplément forfaitaire séparé : une vraie recherche web
  déclenchée sur `/v1/responses` a fait passer `web_search.num_requests` de `0` à `1`, mais le
  coût réel de cette recherche (le contenu des résultats injecté dans le contexte) se voit déjà
  dans `usage.total_tokens` (8 432 tokens d'entrée sur cette requête, contre 62 sur un appel
  d'outil classique sans recherche) — donc déjà couvert par la facturation au tier existante,
  sans ligne de facturation séparée à ajouter.

### 8.1ter Disponibilité des modèles

**Aucune sonde synthétique par modèle.** Trois mécanismes complémentaires la remplacent, dont
aucun ne coûte une requête d'inférence.

1. **L'uptime dérivé du trafic réel.** `usage_events` porte déjà un `status`
   (`success`/`error`/`timeout`) par requête. L'uptime affiché sur `/models` et `/models/[slug]`
   se calcule depuis là. C'est gratuit, et c'est plus honnête qu'une sonde : ce qu'on montre est
   ce que les utilisateurs ont réellement vécu. Un modèle sans trafic affiche « Not measured »,
   ce que l'UI sait déjà faire.
2. **Un contrôle global de disponibilité du fournisseur**, `GET <PROVIDER_HEALTH_URL>` renvoyant
   `{"ok": true}`. Un check standard, sans inférence, donc sans coût. Il répond à « le
   fournisseur est-il joignable », pas à « quel modèle est en panne ». Historisé dans
   `provider_health_checks` (§5).

   **Construit (Étape 3.6)** : `check-provider-health` (`apps/ingestion/src/inngest/functions/check-provider-health.ts`, cron `*/5 * * * *`, `retries: 0`, `singleton: skip` — un tick encore en cours quand le suivant se déclenche est abandonné, pas mis en file : le tick suivant *est* la relance). K = 3 échecs consécutifs avant `provider/unhealthy` ; premier succès après un tel palier avant `provider/recovered` — un seul de chaque par incident, la transition se lit directement dans les K+1 dernières lignes de `provider_health_checks`, jamais recalculée à partir d'un compteur maintenu ailleurs. `downtime_seconds` (sur `recovered`) vient d'une requête dédiée qui retrouve le vrai début de la panne — une panne peut durer bien plus que K ticks, la fenêtre K+1 ne le montrerait pas.
3. **Un toggle manuel** `models.is_available` dans le back-office (§7.3), pour déclarer un modèle
   indisponible **avant** que le trafic ne le constate.

> 🛑 **Pourquoi pas le `/health` de LiteLLM** — vérifié dans sa documentation, puis chiffré.
> 1. **Il n'est pas gratuit.** Il *« runs a real test request against every configured model, so
>    it costs a few tokens per model »*. Sous la tarification par tranche (§8.1bis), chacune de
>    ces requêtes tombe en Express à 2,7 cauris. À 10 modèles et 5 minutes d'intervalle, cela
>    fait 2 880 requêtes par jour, soit **7 776 cauris — environ 466 $ par mois**, la marge de
>    plus de 1 000 $ de ventes dépensée en sondes.
> 2. **`background_health_checks` ne corrige pas ça**, malgré les apparences. L'option rend la
>    *lecture* gratuite en servant un résultat en cache ; le proxy continue d'échantillonner pour
>    de vrai à chaque intervalle. C'est l'échantillonnage qui coûte, pas la lecture.
> 3. **Il ne renvoie pas `{"ok": true}`** mais `{healthy_endpoints: […], unhealthy_endpoints: […]}`,
>    et **il exige une clé valide**.
>
> `/health/readiness` et `/health/liveliness` restent réellement gratuits et servent à surveiller
> le proxy lui-même, mais ils ne donnent aucune information par modèle.

> 🔒 **`PROVIDER_HEALTH_URL` porte le domaine du fournisseur, et la spec ne cite jamais sa
> valeur.** Un nom de modèle n'identifie pas le fournisseur — beaucoup de revendeurs servent les
> mêmes — mais un nom de domaine, si, et de là sa grille tarifaire publique donne le taux cauri/$
> que le §8.1bis protège. Même règle pour toute page de statut publique : l'état s'affiche, la
> cible du contrôle non.

### 8.2 DodoPayments — strictement un processeur de paiement
Inchangé. **Construit (Étape 3.5)** : `dodoDriver.startCheckout` (`apps/web/src/lib/server/payments/index.ts`) n'appelle qu'un seul endpoint Dodo, `checkoutSessions.create` — `product_cart` (un produit par forfait, provisionné à la main, §8.7), `return_url`, et `metadata: { userId, packId }` seulement. Rien d'autre n'y transite : le webhook (§8.3, §8.4) résout crédits et prix depuis `packById()`, jamais depuis une valeur que la métadonnée se contente de renvoyer.

### 8.3 Inngest — événements
**Construit (Étape 3.3)** : émis depuis SvelteKit — `support_ticket.created`/`support_message.created` (`openTicket`/`replyToTicket`, `apps/web/src/lib/remote/support.remote.ts`), `support_ticket.escalated` (`escalateTicket`, `admin-support.remote.ts`, seulement sur la transition qui pose réellement `escalated_at` — un second clic ne renvoie rien) — via `apps/web/src/lib/server/inngest/client.ts`, qui **attrape et journalise** plutôt que de laisser une panne du bus faire échouer l'action qui vient de committer. `credit_purchase.initiated`, qui figurait ici, **n'est pas émis** : rien ne le consomme, la vérité sur un achat arrive avec le webhook, pas avec l'intention de payer.

**Construit (Étape 3.4/3.5)** : `litellm/request.completed`, `credit_balance.low` émis depuis `sync-usage-events` ; `payment/succeeded`/`payment/failed` émis depuis `POST /webhooks/dodopayments` (`dodo-webhook.ts`) une fois la signature, l'enveloppe et l'accord montant/devise/pack vérifiés — jamais avant.

À émettre depuis le service d'ingestion (Étape 3.6, pas encore construit) : `provider/unhealthy`, `provider/recovered`.

Consommés côté service d'ingestion par des functions dédiées : `sync-usage-events` (construite), `process-payment`/`record-failed-payment` (construites), notification Telegram (`notify-support-telegram`, construite), alerte de solde bas (`check-low-balance-and-notify`, construite).

### 8.4 Service d'ingestion (ElysiaJS + Bun)
- `serve()` Inngest, toutes les functions : `sync-usage-events`, `process-payment`, `record-failed-payment`, `check-low-balance-and-notify`, `notify-support-telegram`, `alert-on-function-failure`, `check-provider-health` (cron, §8.1ter), `reconcile-spend-logs` / `reconcile-spend-logs-nightly` (crons), `check-provider-catalogue` (cron, ci-dessous).
- **Réception de l'usage : push, plus réconciliation.** Le callback de succès de LiteLLM POST vers ce service pour la latence ; `reconcile-spend-logs` relit périodiquement les spend logs de la base LiteLLM — celle qui lui est propre (§2) — pour rattraper ce qu'un POST perdu aurait laissé filer. Sans ce second chemin, une indisponibilité de l'ingestion se traduit par de l'inférence servie gratuitement que rien ne signale. **Mesuré (Étape 5bis, second passage)** : la colonne `request_id` de `LiteLLM_SpendLogs` porte l'id de la réponse amont, pas notre identifiant — la clé de diff correcte est `metadata->>'litellm_call_id'` (jsonb), confirmée identique à ce que le callback reçoit sur des requêtes réelles.

  **Construit (Étape 3.6)** : deux functions plutôt qu'une — `reconcile-spend-logs` (cron `*/10 * * * *`, fenêtre 6 h) et `reconcile-spend-logs-nightly` (cron `20 4 * * *`, fenêtre 48 h) — partageant une seule implémentation (`billing/reconcile-spend-logs.ts`). Le plan initial décrivait une function unique sur deux crons ; distinguer lequel a déclenché un run donné dépend de `event.data.cron`, un champ que le SDK ne type pas et qu'aucun compte Inngest Cloud réel n'était disponible pour vérifier en direct — se tromper aurait fait tourner la mauvaise fenêtre en silence, un risque à ne pas prendre sur du code adjacent à l'argent. Pagination par keyset sur `("startTime", request_id)`, page 500 ; chaque ligne absente de `usage_events` repasse par **la même transaction `recordUsage`** que le callback en direct (`source: 'reconciliation'`, `tool_usage_known: false`) ; une ligne `litellm_call_id IS NULL` est comptée et jamais réémise. Vérifié en direct contre les 13 vraies lignes de `LiteLLM_SpendLogs` de la session de mesure (Étape 5bis) : les 13 correctement identifiées comme absentes et rattrapées, un second passage n'en retrouve aucune.
- Webhook DodoPayments, intégration LiteLLM (usage), contrôle de disponibilité du fournisseur (§8.1ter — **pas** le `/health` de LiteLLM, qui coûte une requête d'inférence par modèle).
- Seul service à écrire `usage_events`, `credit_purchases`, `provider_health_checks`, `provider_model_snapshots`, et à décrémenter `user_billing.balance` sur usage. **C'est lui qui applique la grille de tranches** (§8.1bis) : il reçoit des compteurs de tokens, jamais un montant. Les ajustements admin (`credit_adjustments` + incrément du solde) restent côté SvelteKit, voir l'exception du §5.

**Construit (Étape 3.4)** : `POST /litellm/usage` (`apps/ingestion/src/routes/litellm-usage.ts`, `parse: 'none'`, bearer + `timingSafeEqual`, 401/400/413/503/202 — valide la forme puis se contente de relayer l'event à Inngest, jamais de débiter en ligne) et `POST /litellm/alerts` (`litellm-alerts.ts`, même bearer, relais synchrone vers Telegram, pas d'Inngest — rien à redélivrer côté proxy, qui avale déjà ses propres échecs d'envoi). `sync-usage-events` (`inngest/functions/sync-usage-events.ts`, `retries: 4`) exécute `recordUsage` (`billing/record-usage.ts`, **pure DB**, une transaction) dans cet ordre : résout le compte via `litellm_keys.user_id` (autoritaire sur `data.user_id`, alerte sur désaccord ou clé inconnue) → vérifie que le compte existe (`NonRetriableError` sinon) → lit `billing_pricing` **dans la transaction** → insère `usage_events` avec `ON CONFLICT (request_id) DO NOTHING RETURNING id` (0 ligne ⇒ déjà traité, ni débit ni alerte) → débite et apprend en une seule requête si le seuil des 90 % est franchi → avance `litellm_keys.last_used_at`. `check-low-balance-and-notify` (§8.6) consomme `credit_balance.low` avec sa propre garde `UPDATE … WHERE low_balance_alert_sent_at IS NULL … RETURNING`.

⚠️ **`event.data` n'est pas typé par le SDK dans le corps d'une function** (mesuré : un trigger `{ event: nom }` ne restreint pas `event.data` au schéma de l'event enregistré, même quand le nom correspond exactement — il reste `BasicDataAny`). Chaque function revalide donc `event.data` avec le schéma Zod réel de `@teggrouter/shared` avant de l'utiliser, `notify-support-telegram` (§3.3) y compris — corrigé dans la même passe que cette étape après l'avoir découvert ici.

**`check-provider-catalogue`** (cron `0 0 */3 * *`, `retries: 2`) — **Construit (Étape 3.6)**. `GET {PROVIDER_API_BASE}/models` (l'endpoint du fournisseur lui-même, mesuré à l'Étape 5bis : pas celui de LiteLLM, qui ne reflète que `config.yaml`), filtré aux entrées dont `capabilities` contient `responses` (les modèles texte que ce document vend — pas les entrées image/vidéo/tts/stt/embedding que le même endpoint liste aussi). Écrit une ligne dans `provider_model_snapshots` à chaque exécution ; si l'ensemble d'ids diffère de la ligne précédente (un modèle apparu ou disparu), alerte Telegram nommant précisément le diff — jamais le catalogue entier, pour ne pas noyer un ajout dans une liste de quinze entrées. Gratuit : aucune inférence, un seul `GET`. Ne touche jamais `models.family`/`api_surfaces` — un modèle réellement nouveau reste une décision humaine (ajouter la ligne, choisir sa famille, rédiger sa fiche), cette function ne fait que le signaler. La forme exacte de la réponse du fournisseur n'a jamais été fixée par écrit (l'endpoint a été trouvé en direct pendant l'Étape 5bis, pas documenté) : l'enveloppe OpenAI-style (`{ data: [...] }`) et un tableau nu sont acceptés tous les deux, chaque entrée validée individuellement — une entrée mal formée est comptée et ignorée plutôt que de faire échouer tout le passage. `PROVIDER_API_BASE`/`PROVIDER_API_KEY` sont dupliquées dans l'env de l'ingestion (optionnelles, jamais journalisées) plutôt que partagées avec `.env.litellm` : deux fichiers gitignorés distincts, même valeur.

### 8.5 Stockage objet (R2) — uploads support

> **Écart assumé : l'upload passe par l'application, pas par une URL présignée.** Le driver local ne sait pas présigner, donc présigner voudrait dire deux chemins d'upload dont un seul serait jamais exercé ici. C'est aussi la forme la plus sûre : une pièce jointe de ticket contient des données client, et une URL GET présignée est un jeton au porteur qui marche pour quiconque se la fait transférer. Le téléchargement passe par `routes/attachments/[attachmentId]/+server.ts`, qui **revérifie qui demande** — propriétaire du ticket, ou staff, et pour un modérateur seulement dans son périmètre — et sert en `Content-Disposition: attachment` avec le type stocké, jamais celui annoncé par le navigateur.
>
> Limites dans `lib/config/attachments.ts`, partagées entre le formulaire qui les annonce et le serveur qui les applique : 5 Mo par fichier, 3 par message, liste blanche de types vérifiée **par extension et par les octets de tête**. La borne réelle sur la mémoire reste `BODY_SIZE_LIMIT` (§12) : `form()` résout son entrée via `request.formData()`, donc tout le corps multipart est déjà parsé quand le handler tourne — un commentaire du code a affirmé le contraire un moment, c'était faux.

Inchangé.

### 8.6 Alerte de solde bas (90% consommé) & confirmation de recharge
Dans la même transaction que le débit d'usage (§8.1bis), après mise à jour de `user_billing.balance`, le service d'ingestion vérifie si `balance <= 0.1 × last_purchase_credits` et si `low_balance_alert_sent_at` est `null`. **Si `last_purchase_credits` est `null`** — compte crédité uniquement par ajustement admin, sans achat — il n'y a pas de seuil et aucune alerte n'est envoyée. Sinon : event Inngest `credit_balance.low`, consommé par une function dédiée qui envoie l'e-mail via Resend et fixe `low_balance_alert_sent_at` (remis à `null` à chaque nouvel achat réussi). Par ailleurs, `process-payment` (déclenchée par `payment/succeeded`) envoie l'e-mail de confirmation **et** insère une `user_notifications` (type `purchase_confirmation`) pour la cloche in-app.

**Construit (Étape 3.4/3.5)** : `sync-usage-events` calcule le franchissement du seuil dans le `RETURNING` de la requête qui débite (`sale >= 90%` ⇒ event envoyé sur **chaque** débit tant que le solde reste bas — délibérément non filtré côté envoi). C'est `check-low-balance-and-notify` qui garantit l'unicité, et par **claim avant envoi**, pas l'inverse : `UPDATE user_billing SET low_balance_alert_sent_at = now() WHERE user_id = … AND low_balance_alert_sent_at IS NULL RETURNING`, zéro ligne ⇒ un autre passage a déjà réclamé l'alerte, celui-ci s'arrête avant de lire l'adresse ou d'appeler le driver mail. `process-payment` fait le pendant côté achat : `applySuccessfulPurchase` d'abord (`@teggrouter/db`, partagée avec le driver local du web — `applied: false` ⇒ tout ce qui suit s'arrête, webhook redélivré ou perdant une course), puis le reçu (Resend, adresse lue dans `user`, jamais dans les métadonnées du paiement) et la notification cloche, celle-ci sous sa propre garde `WHERE NOT EXISTS`.

> **Décision** : le seuil se calcule sur les crédits du **dernier achat réussi**, pas sur le cumul à vie — cohérent avec la remise à `null` de `low_balance_alert_sent_at` à chaque recharge, qui indique que l'alerte est pensée par cycle de recharge. Avec un cumul à vie, un utilisateur ayant rechargé plusieurs fois recevrait l'alerte bien avant d'avoir consommé 90% de ce qu'il lui reste réellement de disponible (ex. dix recharges de 25$ → alerte à 8 000 crédits restants, soit un forfait entier).

### 8.7 Prompts et réponses : rien n'est archivé
**Décision inverse de celle qui figurait ici** : aucun contenu de prompt ni de réponse n'est jamais écrit — ni en base, ni dans evlog, ni sur R2. Le callback de succès LiteLLM envoie au service d'ingestion des compteurs (`request_id`, tokens, latence, statut — §8.1bis), jamais le texte échangé, et `litellm_settings.turn_off_message_logging` désactive la journalisation des messages côté proxy lui-même.

Ce que ça change concrètement :
- La politique de fair use n'a volontairement **pas de liste de contenus interdits** (§1) : elle s'instruit par le volume et le motif d'usage, que `usage_events` porte déjà (utilisateur, modèle, tokens, horodatage, statut). Un signalement d'abus s'investigue depuis ces compteurs et depuis ce que le rapporteur fournit lui-même, pas depuis un contenu qu'on aurait conservé.
- Pour le support, l'utilisateur joint son propre prompt au ticket s'il veut qu'un membre du staff le voie (§8.5) — ce n'est jamais la plateforme qui le retient de son côté.
- R2 ne sert donc qu'aux pièces jointes de ticket (§8.5) : pas de bucket ni de préfixe `logs/`, pas de règle de cycle de vie à 90 jours, pas de fonction `archive-prompt-log`.
- **Posture RGPD renforcée** : `/privacy` et la FAQ passent de « conservé 90 jours » à « non conservé » — une garantie plus forte, et un argument commercial réel pour une cible qui envoie du code propriétaire dans ses prompts.

Le fournisseur amont, lui, conserve de son côté (`"store": true`, `prompt_cache_retention: "24h"` observés dans sa réponse) quoi qu'on fasse ici : c'est précisément pour ça que la FAQ doit obtenir sa politique de rétention et d'entraînement par écrit avant de publier une réponse en son nom (§7.1).

### 8.8 Observabilité applicative — evlog
- **SvelteKit** : `evlog/sveltekit` — `createEvlogHooks()` dans `hooks.server.ts`, logger accessible via `event.locals.log` et `useLogger()`, un "wide event" structuré émis par requête (méthode, route, statut, durée, contexte ajouté via `log.set()` au fil du handler).
- **Service d'ingestion** : `evlog/elysia` — plugin `.use(evlog())`, `log` injecté dans le contexte de chaque route/handler, même principe.
- **Drain** (destination des logs) : `evlog/fs` (fichier local) — décision actée (§3, §12), pas de dépendance externe supplémentaire sur le VPS. Un adaptateur self-hosted plus complet (Loki, ClickHouse) ou cloud (Axiom, Better Stack) reste une évolution possible si un vrai stack d'observabilité est mis en place plus tard.
- Ne sert **pas** à loguer le contenu des prompts/réponses (§8.7) — seulement les événements applicatifs (requêtes, erreurs, latences, contexte métier léger).

**Construit (Étape 6).** `evlog@2.29.0`, `evlog/vite` dans `vite.config.ts` (`{ service: 'web',
sourceLocation: 'dev' }` — initialise le logger à la compilation, retire `log.debug()` du build
de production ; l'ingestion est Bun seul, donc `initLogger({ env: { service: 'ingestion' },
drain: createFsDrain(...) } )` explicite dans `index.ts`). `hooks.server.ts` :
`sequence(evlogHandle, handleAuth)`, `handleAuth` pose `event.locals.log.set({ user: { id,
role } })` — jamais l'e-mail. `EVLOG_DRAIN_PATH` (`src/env.ts`, défaut `.evlog/logs`) pointe
`createFsDrain({ dir, maxFiles: 60, maxSizePerFile: 50 MB })`, enveloppé dans
`createDrainPipeline` — sans quoi evlog attend le drain **en ligne** avant de rendre chaque
réponse, et le drain fichier relit et retrie tout le répertoire à chaque écriture pour appliquer
`maxFiles` (mesuré : 0,125 ms contre 0,0017 ms sur le chemin de requête). ⚠️ `maxFiles` compte
des **fichiers, pas des jours** : dès qu'un jour dépasse `maxSizePerFile` il bascule en
`<date>.1.jsonl`, `<date>.2.jsonl`… et chacun consomme un emplacement. C'est un budget disque
(ici 3 Go par service), pas une durée de rétention. Le drain fichier est l'archive ; en
production evlog coupe son afficheur lisible et écrit un JSON par ligne sur stdout, que le
driver `json-file` de compose conserve — c'est `docker compose logs -f` la surface de lecture
courante. La seule rotation qui existe (pas
de logrotate, §12).

⚠️ **Les types de `handleError` avaient bien divergé, mesuré via `bun run check`** — pas
seulement l'emplacement d'import du plan initial. Kit 3 façonne l'argument de `HandleServerError`
en union discriminée (`CaughtError<Issue>`), dont `status`/`message` n'existent que sur certaines
variantes ; le type d'`evlog/sveltekit`'s `handleError` les exige tous deux, sans condition. Pas
un cast : `handleError` construit l'objet attendu explicitement (`{ error, event, status:
status ?? 500, message: error instanceof Error ? error.message : String(error) }`) avant de
l'appeler, pour qu'une vraie erreur atteigne quand même le wide event sur la variante qui ne
porte ni l'un ni l'autre. Le court-circuit 404 reste au-dessus, avant tout appel à evlog — une
404 est un fait sur la requête, pas une panne — et le `console.error` d'origine a disparu.

**Ingestion — enrichissement Inngest.** Chaque étape Inngest (déclenchée par événement ou par
cron) arrive comme un `POST /api/inngest` ordinaire, donc `evlog/elysia` lui a déjà ouvert un
wide event avant que le handler de la fonction ne tourne — sans rien de plus, les dix fonctions
se liraient comme un `POST /api/inngest 200` indistinct les unes des autres.
`inngest/logging.ts::logRunContext(fnId, runId, attempt)` appelle `useLogger().set({ inngest:
{ fn, runId, attempt } })`, en tête de chaque handler (`runId`/`attempt` ajoutés à la
déstructuration déjà là). Enveloppé dans un `try/catch` plutôt que supposé toujours actif :
`@inngest/test`'s `InngestTestEngine` invoque le handler directement, sans requête HTTP et donc
sans contexte de logger actif — mesuré en lançant la suite `apps/ingestion` (9/9 passent), qui
n'appelle jamais `initLogger()` et voit quand même les logs `log.*` fonctionner (evlog s'auto-
initialise en retard avec ses défauts).

`log.ts` (ingestion) garde exactement la même signature d'appel (`log.info(event, fields)`)
promise par son commentaire de placeholder — seul son intérieur change, pour déléguer à `log`
d'`evlog`.

### 8.9 Notifications staff — Telegram
**Construit (Étape 3.3)** : une Inngest function (`notify-support-telegram`, `apps/ingestion/src/inngest/functions/notify-support-telegram.ts`), trois triggers — `support_ticket.created`, `support_message.created`, `support_ticket.escalated` — et envoie un message via `POST https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/sendMessage` vers `TELEGRAM_STAFF_CHAT_ID` (un groupe ou canal Telegram partagé par le staff). Pas de SDK nécessaire, un simple appel HTTP suffit. **Texte brut, sans `parse_mode`** : `subject` et `body_preview` viennent de l'utilisateur, et les interpréter comme Markdown/HTML les traiterait comme des instructions de mise en forme plutôt que comme du contenu.

### 8.10 Rendu des fiches modèles (mdsvex)
`lib/server/content/render-model-doc.ts` compile `model_docs.content_md` en HTML via le pipeline markdown de mdsvex (mode markdown seul, pas de composants Svelte dynamiques — voir §3 pour la justification). Utilisé à l'identique par `models.remote.ts` (`query getModelDoc`, page publique) et par `admin-models.remote.ts` (prévisualisation dans `ModelDocEditor`).

### 8.11 better-auth — plugins admin/2FA
`admin` (rôles `user`/`moderator`/`admin`), `twoFactor` (obligatoire pour `moderator` et `admin`) — ajoutés côté serveur et client, migration dédiée.

**Configuration de l'adapter Drizzle** : `drizzleAdapter` reçoit le namespace `schema` complet de `@teggrouter/db` (tables **et** `relations()`), et `advanced.database.joins` est à `true` — `/get-session`, appelé à chaque requête, se résout ainsi en une seule requête SQL.

Le générateur a bien émis `twoFactorRelations` avec la table `two_factor` : la jointure reste active. Le vrai risque est ailleurs — **ne jamais déclarer un second `relations(user, …)`** dans nos modules, il remplacerait le `userRelations` généré et couperait l'optimisation en silence (§5). Le seul signe d'une désactivation est la ligne de log `Falling back to regular query`.

> 🛑 **`...adminAc.statements` dans le rôle admin ouvrait l'usurpation d'identité et la suppression de compte.** Mesuré, pas supposé : avec une session admin, `POST /api/auth/admin/impersonate-user` répondait **200** et renvoyait une session au nom du compte visé, et `POST /api/auth/admin/remove-user` répondait **`{"success": true}`** et supprimait le compte. Ces endpoints sont servis tels quels par `api/auth/[...all]` — rien de l'application n'est consulté au passage, **y compris `deleteUser.beforeDelete`**, seul endroit qui révoque les clés LiteLLM. Une suppression par cette route laisse donc des clés vivantes au gateway pour un compte qui n'existe plus.
>
> Ni l'usurpation ni la suppression dure ne sont des fonctionnalités du produit : le rôle `admin` ne déclare plus que `user: ['ban']`, la seule statement réellement utilisée (`auth.api.banUser`/`unbanUser`). Après correction : impersonate → **403**, remove-user → **403**, ban d'un utilisateur ordinaire → **200** (inchangé).
>
> **Leçon générale** : la doc dit que `adminRoles` n'est pas requis quand on fournit `ac`/`roles`, *« those roles will have exactly the permissions you grant them »*. C'est vrai dans les deux sens — ce qu'on étale dans `newRole` on le publie comme endpoint HTTP. `permissions.ts` gouverne les endpoints de better-auth ; il ne protège aucune page. Les pages et les remote functions sont gardées par `guards.ts` et `admin-guards.ts`, et confondre les deux est la façon dont un rôle paraît restreint tout en ne l'étant pas.
>
> 🛑 **La 2FA obligatoire du §6.2 n'était appliquée que par un layout de page.** `(dash)/+layout.server.ts` redirigeait vers l'enrôlement, et `requireStaffActor()` ne lisait jamais `twoFactorEnabled` — or les remote functions ne passent pas par les layouts. Une session staff jamais enrôlée était donc renvoyée vers l'écran d'enrôlement pendant que **tous les endpoints admin restaient joignables en POST direct**. Le contrôle est passé dans `requireStaffActor()`, là où tous les chemins staff convergent réellement. L'enrôlement n'en souffre pas : `/admin/settings/security` n'appelle aucune remote function, uniquement les endpoints de better-auth via `authClient`.

> ⚠️ **`/send-verification-email` est ouvert et prend une adresse dans le corps.** Vérifié avant de toucher quoi que ce soit — et l'audit qui l'a signalé se trompait sur le point important : ce **n'est pas** un oracle d'énumération, une adresse inconnue et une adresse réelle répondent toutes deux `200 {"status":true}` et seule la seconde produit un message. Ce qui était ouvert, c'est l'envoi lui-même : la boîte d'un inconnu remplie de « confirmez votre adresse », et la réputation d'envoi dépensée à le faire dès que Resend est réel. Restreint à l'adresse du compte qui demande.

> 🛑 **Un admin ne réinitialise pas le mot de passe d'un autre admin.** Poser le mot de passe de quelqu'un puis se connecter à sa place, c'est de l'usurpation avec son nom sur chaque action qui suit — la capacité même retirée du rôle plus haut, atteinte par une autre porte. Entre pairs il n'y a pas non plus d'argument de récupération : `/forgot-password` marche pour un compte staff. La réinitialisation d'un **modérateur** reste, parce que le §6.2 la demande et que l'asymétrie est le sujet — le compte réinitialisé n'atteint ni les paiements, ni les stats, ni aucun solde.

> 🛑 **Un invariant écrit dans une remote function n'est pas un invariant.** « On ne bannit pas un compte staff » vivait dans `admin-users.remote.ts` seulement, alors que `/api/auth/admin/ban-user` est joignable directement. La règle est passée dans un `hooks.before` de `betterAuth`. Un seul contrôle suffit pour les deux invariants : se bannir soi-même, c'est bannir un compte staff, puisque seul le staff atteint cet endpoint — refuser toute cible staff refuse aussi l'auto-ban, sans avoir à résoudre la session de l'appelant.

> ⚠️ **better-auth ne voit pas l'adresse du client dans SvelteKit**, et le dit : *« Rate limiting could not determine a client IP and is falling back to a single shared per-path bucket »*. Conséquence : **un seul seau partagé par chemin, pour tout le monde**. La protection anti-force-brute du §11 se retourne alors contre les utilisateurs — une personne qui martèle `/sign-in/email` bloque la connexion de tous les autres. Le handler ne reçoit qu'une `Request`, jamais la socket.
>
> Correctif en place dans `api/auth/[...all]/+server.ts` : l'en-tête `x-forwarded-for` est **écrasé** par `event.getClientAddress()` avant d'appeler `auth.handler`. Écrasé et non complété — un `x-forwarded-for` entrant vient de l'appelant et peut dire n'importe quoi, alors que `getClientAddress()` est la valeur dont SvelteKit répond. Derrière le reverse proxy (nginx, §12), c'est `ADDRESS_HEADER`/`XFF_DEPTH` d'adapter-node qui décide jusqu'où remonter la chaîne — une décision de déploiement, pas de code. `advanced.ipAddress.ipAddressHeaders` est écrit explicitement côté better-auth pour que la paire soit lisible des deux côtés.

### 8.12 Droits RGPD — suppression de compte & export de données
- **Suppression** : en libre-service depuis `(app)/settings` (`command deleteAccount`), avec confirmation explicite. Révoque toutes les `litellm_keys` de l'utilisateur (appel synchrone à LiteLLM), déclenche la suppression du compte via better-auth, et les crédits restants sont **forfaités** (cohérent avec l'absence de remboursement — pas de conversion en argent).
- **Export** : pas de self-service automatisé pour l'instant — la demande passe par un ticket support ; l'admin traitant le ticket utilise `exportUserData` (compile profil, historique d'achats, usage en un export JSON) et le transmet manuellement en réponse.

### 8.13 Annonces (notifications in-app diffusées)
`command sendAnnouncement` (admin uniquement) insère une `user_notifications` (type `announcement`) pour tous les utilisateurs ou une sélection — distinct des `system_messages` (bannière/popup globale, visible même sans connexion) : l'annonce est personnelle et apparaît dans la cloche de notifications de chaque destinataire.

## 9. Remote functions, rendu & caching
Inchangé dans le principe (query/command/form uniquement, pas de `load()` hors gardes d'accès transverses).

> ⚠️ **Un `form()` de Kit 3 exige `form.fields.as(...)`.** Un simple `name="packId"` est refusé à la soumission — le formulaire n'envoie rien, et la seule trace est un message dans la console du navigateur : *« Form contained a field that wasn't created with form.fields.as(...) »*. Rien côté serveur, rien à l'écran. La documentation publique décrit encore l'API de Kit 2.
>
> Corollaire découvert au passage : **les erreurs de validation sont invisibles tant qu'on ne les affiche pas.** Un `allIssues()` non rendu donne un bouton qui ne fait rien. Tout formulaire doit rendre ses `issues`, et tout champ à choix doit avoir une valeur par défaut — sans quoi la première soumission échoue sur un choix que la page n'a jamais demandé.

> ⚠️ **Un `Date` interpolé dans un `sql\`…\`` brut casse à l'exécution.** `sql\`coalesce(a, b) >= ${start}\`` avec `start: Date` échoue par *« The "string" argument must be of type string … Received an instance of Date »* : sans colonne adjacente, le driver n'a aucun type à inférer. Les helpers typés (`gte(colonne, date)`) n'ont pas le problème — ils portent la colonne. Quand un `coalesce()` empêche de les utiliser, lier `${start.toISOString()}::timestamptz`. Trouvé en ouvrant la page, pas en compilant : `bun run check`, le lint et le build passaient tous, et la frontière `failed` de la page transformait le 500 en message propre — un rendu correct au-dessus d'une requête qui n'a jamais tourné.

> ⚠️ **`{#await maQuery()}` ne réagit pas à `refresh()`.** Le bloc résout une fois la promesse et n'écoute plus rien : après un `form` qui appelle `void maQuery().refresh()` côté serveur, la page continue d'afficher l'ancienne liste. Aucune erreur, aucun avertissement — juste des données périmées, ce qui est pire qu'une page vide. La forme réactive est `const items = $derived(await maQuery())` (ou `query.current`), documentée comme la forme recommandée. **Règle : toute query rafraîchie par un `form` ou un `command` s'attend dans un `$derived`, jamais dans un `{#await}`.** Un `{#await}` reste correct quand c'est *l'argument* qui change (la clé change, donc la promesse aussi) — c'est le cas de `getUsage(filtre)`.

> ⚠️ **Un fichier `.remote.ts` ne peut rien exporter d'autre que des remote functions.** Un `export const mySchema = z.object(...)` posé à côté des `query`/`form` casse le build : *« … is invalid — all exports from this file must be remote functions »*. Les `export type` passent (effacés à la compilation), pas les valeurs. Le piège est le moment de la découverte : **`bun run dev` sert le fichier sans broncher**, seule l'analyse du build de production refuse. Même famille que le 404 de `/api/auth/*` — vérifier en dev ne prouve rien.

> ⚠️ **`<svelte:boundary>` avec un snippet `pending` défait le rendu serveur.** Vérifié en interrogeant les pages servies : c'est le squelette qui part dans le HTML, les données n'arrivent qu'au navigateur — un catalogue public devient invisible aux moteurs de recherche. Pire, un `error(404)` levé dans la query est intercepté par la frontière et la page répond **200**.
>
> Règle retenue : **aucune frontière `pending` sur une page publique ou indexable**. On y attend directement la query, ce qui coûte un premier octet plus lent et rend correctement le contenu *et* le statut HTTP. Les frontières restent légitimes dans `(app)` et `(admin)`, derrière authentification, où la vitesse perçue prime et où rien n'est indexé. `getModelDoc` et `listNotifications` s'ajoutent aux candidats de cache léger (`getModelDoc` : TTL modéré, invalidé après une édition admin ; `listNotifications` : pas de cache, doit refléter l'état de lecture en temps réel).

## 10. Tests

- **Unitaires** : inchangé + rendu markdown (`render-model-doc.ts`, vérifier l'absence d'exécution de code embarqué), calcul du seuil de solde bas, contrainte d'ajustement (**montant signé, non nul**, libellé et raison obligatoires — un ajustement négatif est un cas de test, pas une anomalie), et **`packages/shared/src/pricing.ts`** (`pricing.spec.ts`, `bun test`). Ce dernier est le seul module dont une erreur se paie directement en argent : tester les **bornes exactes** (9 999 / 10 000 / 10 001, puis 100 000 / 100 001), une requête portant des `tool_usage` non nuls, la détection de divergence entre `total_tokens` annoncé et `input + output`, et le refus d'une grille dont une tranche dépasserait une borne fournisseur.
- **Composants** : + `NotificationBell`, `ModelDocEditor` (édition + preview), `CreditAdjustmentForm` (raison obligatoire).
- **Intégration** : + notification Telegram et e-mail Resend mockés (`msw`), garde d'accès `moderator` (accès `support`/`models` en lecture, refus sur `users`/`payments`/`stats`/`settings`).
- **E2E** :
  - Parcours utilisateur : + réception d'une notification in-app après un ajustement de crédit admin, historique de crédit affichant le libellé correct.
  - Parcours modérateur : login + TOTP → accès `/admin/support` → répondre à un ticket → consultation du profil de l'utilisateur du ticket uniquement → tentative d'accès à `/admin/users` → refusée.
  - Parcours admin : + ajustement de crédit avec raison obligatoire, édition d'une fiche modèle (markdown + preview), consultation des pages légales.
  - **Parcours admin (Étape 4, `billing.admin.e2e.ts`)** : grille en vigueur visible (table scopée pour ne pas confondre ses cellules avec la note qui la cite), recalcul du brouillon à la frappe sans soumission, `Recommend sale grid` lisant les champs live plutôt que la valeur rendue par le serveur, une tranche de vente qui ne correspond plus à une borne fournisseur refusée en nommant `10,000`, la phrase de confirmation erronée refusée sans rien écrire, une application qui ne change pas la grille de vente n'annonce rien, une application qui la change écrit la nouvelle version, fait grossir l'historique (désormais exclu de `current`, `ne(billingPricing.id, current.id)`) et diffuse `announcement` à tout compte — vérifié en base (`user_notifications`, une ligne par compte non banni). `roles.moderator.e2e.ts` : `/admin/billing` ajoutée à `ADMIN_ONLY`, à la liste des libellés absents de la barre latérale, et à un test dédié — le corps du 404 ne doit jamais contenir « cauris ». Teardown : `e2e/teardown.ts` supprime aussi `billing_pricing` où `note like 'e2e-%'` (append-only — rien d'autre ne la nettoie jamais).
  - **Reprise du texte public (Étape 5)** : `pricing.e2e.ts` (grille de tranches visible, sourcée de `getSaleGrid`, zéro occurrence de `per million`/`provider reports` ; le Q&A « Can prices change? » affirme l'inverse de l'ancien texte), `catalogue.e2e.ts` (filtre par famille sur `/models`, page modèle facturée par tranche, onglet Integration listant les trois endpoints avec le badge « Native »), `guides.e2e.ts` (le guide Codex pose `wire_api = "responses"` et n'affiche plus jamais `tgr_your_key_here`). `models.admin.e2e.ts` (nouveau, aucune couverture n'existait avant pour cet écran) : le badge Unavailable apparaît sur les trois surfaces (admin, catalogue public, fiche modèle) au marquage `is_available` puis disparaît au démarquage ; l'éditeur famille/surfaces pré-remplit correctement le radio et les cases à cocher depuis les données existantes (le seul endroit de l'app où un `checked` explicite complète `.as('radio'/'checkbox', …)`, qui ne porte que l'identité de l'option, jamais la sélection courante), et une surface décochée puis sauvegardée disparaît réellement de l'onglet Integration public. Les deux tests admin restaurent l'état du seed (`claude-opus-5`) avant de terminer, puisque `models` n'a pas d'isolation `e2e-%` comme `billing_pricing`.
- **CI** : inchangé.
- **`apps/ingestion`** (Étape 3.7, `bun test`) : `test/setup.ts`, préchargé (`bunfig.toml`) devant chaque fichier. **Refuse de tourner contre une base dont le nom ne finit pas par `_test`** (`TEST_ALLOW_SHARED_DB=1` lève l'exception, jamais en CI) — mesuré à la construction : sans ce garde-fou, une variable d'environnement mal exportée pointerait la suite droit sur la base de dev, voire pire. Applique les migrations elle-même au premier run, donc une base vide suffit. Comptes sous préfixe `test-<runId>-`, teardown en cascade — **sauf `usage_events`/`credit_purchases`**, en `ON DELETE SET NULL` plutôt qu'en cascade (§5, pour ne jamais perdre l'historique de facturation d'un compte supprimé), donc supprimés explicitement par `user_id` **avant** l'utilisateur, pas après : une fois la ligne mise à `NULL` par la suppression, l'appartenance au run est perdue. `msw` (`onUnhandledRequest: 'error'`) — **mesuré à la construction (première tâche de cette étape) : intercepte le `fetch` global de Bun sans détour**, aucun repli `spyOn` nécessaire — avec un handler de base pour l'envoi d'events Inngest en mode dev (`POST http://localhost:8288/e/:key`), sinon chaque test appelant une function Inngest devrait le déclarer lui-même.

> ⚠️ **La suite tourne contre `node build`, pas `vite preview`.** Ce ne sont pas le même serveur, et la différence a déjà coûté une fois : tous les `/api/auth/*` répondaient 404 dans un build de production en marchant parfaitement en dev, et rien dans la suite ne pouvait le voir. adapter-node est ce que le déploiement exécute, donc c'est ce que la suite exécute — il applique `BODY_SIZE_LIMIT`, résout `ORIGIN` et lit les en-têtes d'adresse comme la production.
>
> Le basculement a immédiatement révélé ce qu'il devait révéler : **`node build` ne lit pas `.env`** — c'était Vite qui le faisait. `DATABASE_URL` et `BETTER_AUTH_SECRET` sont donc passés explicitement dans `webServer.env`, exactement comme un systemd ou un conteneur les fournirait. La suite échoue maintenant pour les mêmes raisons que la production, au lieu d'hériter silencieusement d'un environnement qui n'existera pas là-bas.

> ⚠️ **Les workers Playwright n'héritent pas du `.env` chargé par bun.** Mesuré avec un projet-sonde : `DATABASE_URL: UNSET` dans le worker, alors que l'application testée parlait très bien à la base — `webServer` reçoit son propre environnement. Conséquence passée inaperçue : `e2e/teardown.ts` commençait par `if (!url) return;`, donc **chaque exécution de la suite depuis sa création avait sauté son nettoyage en silence** et laissé un compte par test derrière elle (55 comptes trouvés en base). `e2e/env.ts` lit le `.env` explicitement et **lève** si la variable manque. Règle : un nettoyage qui peut ne rien faire doit échouer bruyamment, sinon il rapporte un succès en n'ayant rien nettoyé.

> **Comment la suite est découpée**, parce que le débit d'inscription l'impose : better-auth n'accepte que **3 inscriptions par 10 secondes et par adresse IP** (mesuré contre le serveur buildé), et tous les workers viennent de 127.0.0.1. D'où cinq projets — `setup` (un compte utilisateur partagé), `anon` (pages publiques et l'inscription elle-même), `user`, `staff-setup` (admin + modérateur), `admin`, `moderator`. Les comptes staff sont créés **en processus** via `scripts/staff-account.ts`, ce qui contourne à la fois la limite de débit et le refus de `role` en entrée de requête. Chaque compte staff passe ensuite par l'enrôlement TOTP réel : `e2e/totp.ts` génère les codes (RFC 6238, vérifié contre les vecteurs publiés), parce qu'un stub ferait que la suite n'exerce jamais la garde qui protège tous les soldes de la plateforme.

## 11. Variables d'environnement

Deux mécanismes distincts, parce que `$app/env/*` n'existe que dans un process Vite (§3).

### `apps/web` — déclarées dans `src/env.ts`

Chacune porte un `schema` Zod ; une valeur manquante ou invalide empêche l'app de démarrer.

⚠️ **Ce tableau décrit l'état visé, pas l'état déclaré.** `src/env.ts` n'en déclare aujourd'hui que vingt-deux — celles dont la fonctionnalité existe : `INNGEST_DEV`/`INNGEST_EVENT_KEY` depuis l'Étape 3.3, `DODO_PAYMENTS_ENVIRONMENT`/`DODO_PRODUCT_ID_STARTER`/`DODO_PRODUCT_ID_STANDARD`/`DODO_PRODUCT_ID_SCALE` depuis l'Étape 3.5, `EVLOG_DRAIN_PATH` depuis l'Étape 6. Les autres (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`) arriveront avec le service qui les consomme. `DODO_PAYMENTS_RETURN_URL`, qui figurait ici, **n'existe pas** : le retour de checkout est construit depuis `ORIGIN`, déjà requise pour tout le reste — une variable de plus pour la même valeur aurait été une source de désaccord, pas une clarté. `DB_MIGRATIONS_DIR` fait exception et n'y figurera jamais : elle est lue par `process.env` dans `packages/db`, hors du mécanisme `$app/env`. Quelqu'un qui provisionne aujourd'hui ne doit pas chercher à renseigner ce que l'app ne lit pas encore. Toutes sont **privées et dynamiques** sauf mention contraire — `public: true` n'est posé que sur ce qui doit atteindre le navigateur, et aucune n'a besoin d'être `static` (une valeur inlinée au build interdirait de réutiliser la même image d'un environnement à l'autre).

| Variable | Portée | Note |
|---|---|---|
| `DATABASE_URL` | privée | Postgres partagé |
| `ORIGIN` | privée | **Consommée par better-auth uniquement** — plus par adapter-node, qui fige son origine au build depuis `kit.paths.origin` (§12). **Doit correspondre au port réellement servi** : better-auth en fait son `baseURL` et rejette en 403 toute requête dont l'`Origin` diffère. Un aperçu de production sur 4173 avec un `ORIGIN` à 5173 fait échouer chaque connexion pour une raison sans rapport avec le code. URL publique de l'app — remplace l'ancien `PUBLIC_APP_URL`, déjà consommée par adapter-node et par le `baseURL` de better-auth |
| `BETTER_AUTH_SECRET` | privée | 32 caractères à haute entropie en production |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | privées | OAuth utilisateur |
| `LITELLM_ADMIN_BASE_URL` / `LITELLM_ADMIN_API_KEY` | privées | Provisioning des clés virtuelles |
| `DODO_PAYMENTS_API_KEY` | privée | Création du checkout |
| `DODO_PAYMENTS_ENVIRONMENT` | privée | `test_mode` / `live_mode`, défaut `test_mode` |
| `DODO_PRODUCT_ID_STARTER` / `_STANDARD` / `_SCALE` | privées | Un produit Dodo par forfait (§8.7) — requis dès que `DODO_PAYMENTS_API_KEY` l'est |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` | privées | URLs présignées des pièces jointes support |
| `RESEND_API_KEY` | privée | Uniquement le reset de mot de passe staff côté web. **Absente ⇒ driver local** : le message est écrit dans un fichier au lieu d'être envoyé (§6.1) |
| `EMAIL_FROM` | privée | Expéditeur des e-mails. Sans elle, un reset part sans adresse d'envoi valide |
| `LOCAL_MAIL_DIR` | privée | Où le driver local écrit les messages, `.mail/` par défaut. Un lien de réinitialisation qui défile dans un terminal est inutilisable ; le fichier est ce qui rend le parcours praticable et testable (§6.1) |
| `LOCAL_STORAGE_DIR` | privée | Où le driver de stockage local range les pièces jointes, en l'absence de R2 |
| `INNGEST_DEV` | privée | `"1"` envoie les events vers un `inngest dev` local (non signé) au lieu d'Inngest Cloud. Lue comme une chaîne littérale, jamais coercée — `"false"` ne doit pas évaluer vrai |
| `INNGEST_EVENT_KEY` | privée | Émission d'events (`inngest.send()`). **Pas de clé de signature côté web** : cette app n'exécute jamais de function (`serve()` n'y tourne pas), donc rien n'a de requête entrante à vérifier — à la différence de l'ingestion (§11 ci-dessous), qui en a besoin des deux |
| `INNGEST_BASE_URL` | privée | Origine du serveur Inngest auto-hébergé (`http://inngest:8288` sur le réseau compose, §12). Une seule variable couvre les deux sens — le SDK y résout à la fois l'émission d'events et l'enregistrement des functions, que `inngest start` sert sur le même port. **Absente, le SDK vise Inngest Cloud**, ce qui n'est pas une erreur mais un silence : les events prennent un 401 que `emit()` avale par construction, et côté ingestion les functions s'enregistrent chez api.inngest.com pendant que la sonde `--sdk-url` du serveur local atteint bien `/api/inngest` — tout paraît vivant, rien ne s'exécute, aucune requête n'est facturée ni aucun paiement crédité. Optionnelle uniquement pour qu'un vrai déploiement Cloud reste possible |
| `ADMIN_TOTP_ISSUER` | privée | Libellé affiché dans l'app d'authentification. Défaut `teggrouter`. À distinguer par environnement : le staff enrôle la 2FA sur recette **et** sur production, et deux entrées portant le même libellé mènent à saisir le code du mauvais environnement sans pouvoir le savoir |
| `EVLOG_DRAIN_PATH` | privée | Répertoire du drain fichier evlog (`createFsDrain`), NDJSON `<date>.jsonl` — **plus `<date>.N.jsonl` dès qu'un jour dépasse `maxSizePerFile`**. `maxFiles: 60` compte des **fichiers, pas des jours** : avec `maxSizePerFile: 50 Mo` c'est un plafond de 3 Go, pas une garantie de 60 jours. Défaut `.evlog/logs`, relatif au répertoire de travail du process — une valeur suffit en dev, un déploiement la pointe vers un chemin monté et persistant |
| `DB_MIGRATIONS_DIR` | privée, **production uniquement** | Dossier où le déploiement a copié `packages/db/migrations`. Lue via `process.env` dans `packages/db`, hors du mécanisme `$app/env` — voir §12 |
| `API_BASE_URL` | **publique** | L'URL de l'API, affichée dans les guides d'intégration, sur chaque fiche modèle et sur `/api-keys` — remplace `PUBLIC_API_BASE_URL`. **La seule variable publique du dépôt**, donc le seul usage de `$app/env/public` — lu par les guides d'intégration et leur index, la fiche modèle, le tableau de bord et `/api-keys`. Défaut `https://api.teggrouter.com/v1`. Le gabarit de fiche modèle de `admin-models.remote.ts` la **copie dans `model_docs.content_md`** : une fiche créée fige l'URL en base, et la corriger plus tard dans le code ne réparera pas les lignes déjà écrites |

### `apps/ingestion` — validées par Zod sur `Bun.env`

Hors Vite, donc `z.object({...}).parse(Bun.env)` au démarrage, avec le même principe de fail-fast.

| Variable | Note |
|---|---|
| `DATABASE_URL` | Même base que le service web |
| `ORIGIN` | Construction des liens dans les e-mails transactionnels |
| `DODO_PAYMENTS_WEBHOOK_KEY` | Vérification de la signature du webhook |
| `PROVIDER_HEALTH_URL` | Contrôle global de disponibilité du fournisseur, renvoyant `{"ok": true}` (§8.1ter). 🔒 Sa **valeur** identifie le fournisseur et n'apparaît nulle part dans ce document |
| `PROVIDER_API_BASE` / `PROVIDER_API_KEY` | `check-provider-catalogue` (§8.4) — appelé directement, jamais via LiteLLM. Même valeur que `.env.litellm`'s `PROVIDER_API_BASE`, dupliquée plutôt que partagée entre les deux fichiers gitignorés. 🔒 `PROVIDER_API_BASE` n'apparaît nulle part dans ce document, même règle que `PROVIDER_HEALTH_URL` |
| `LITELLM_DATABASE_URL` | Base **propre à LiteLLM**, distincte de `DATABASE_URL` (§2). Lue par `reconcile-spend-logs` |
| `LITELLM_ADMIN_BASE_URL` / `LITELLM_ADMIN_API_KEY` | Intégration LiteLLM côté usage (§8.4, `sync-usage-events`) — distinct de `PROVIDER_HEALTH_URL`, qui ne sert que le contrôle de disponibilité |
| `RESEND_API_KEY` | Confirmation d'achat, alerte de solde bas |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_STAFF_CHAT_ID` | Notification du staff sur nouveau ticket/message |
| `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY` | `serve()` des functions. **Absentes en local** : `INNGEST_DEV="1"` fait tourner le client contre `inngest dev` (non signé, découvert par URL) au lieu d'Inngest Cloud, qui en a besoin. En production auto-hébergée, ce sont les deux mêmes littéraux que `.env.inngest` donne au conteneur `inngest` — `inngest start` **refuse de démarrer** sans les deux (`signing-key` en hexadécimal nu, longueur paire, jamais un préfixe `signkey-prod-…`), et `INNGEST_DEV` doit y rester absente : hors mode cloud le SDK ne vérifie plus aucune signature |
| `INNGEST_BASE_URL` | Origine du serveur Inngest auto-hébergé — voir la même variable côté web ci-dessus. Sans elle ce service enregistre ses dix functions chez api.inngest.com et aucune ne tourne jamais |
| `EVLOG_DRAIN_PATH` | Fichier local du drain evlog |

### Hors des deux mécanismes

`scripts/create-admin.ts` et `packages/db/drizzle.config.ts` s'exécutent en dehors de Vite : ils lisent `process.env` directement, avec leur propre garde.

| Variable | Consommée par |
|---|---|
| `ADMIN_DEFAULT_EMAIL` / `ADMIN_DEFAULT_PASSWORD` / `ADMIN_DEFAULT_ROLE` | **`apps/web/scripts/create-admin.ts`**, pas `scripts/` à la racine : il n'y a pas de `package.json` racine ni de workspaces, donc un script à la racine ne résoudrait ni `better-auth` ni `@teggrouter/db`. Lancé par `bun run create-admin` depuis `apps/web`. Idempotent, refuse un mot de passe de moins de 12 caractères, ne réécrit jamais un mot de passe existant. `ADMIN_DEFAULT_ROLE=moderator` crée un modérateur — nécessaire pour vérifier la séparation des rôles du §6.2, qui ne se teste pas sans un compte portant le rôle faible |
| `DATABASE_URL` | `packages/db/drizzle.config.ts` (drizzle-kit) |

## 12. Déploiement

> 🛑 **`ORIGIN` ne configure plus adapter-node, et sans `PROTOCOL_HEADER` tous les formulaires répondent 403 en production.** Chaîne complète, mesurée :
> 1. Kit refuse toute requête remote non-GET dont l'en-tête `Origin` ne vaut pas `url.origin` (`respond.js` : *« Cross-site remote requests are forbidden »*), et **ce contrôle est sauté en dev et sous `vite preview`** — c'est pourquoi rien ne le voyait.
> 2. adapter-node **6** construit `url.origin` à partir de `kit.paths.origin`, figé **au build** (`ORIGIN: JSON.stringify(builder.config.paths.origin)` dans son `index.js`). La variable d'environnement `ORIGIN` ne l'alimente plus : vérifié en lançant le serveur avec `ORIGIN=http://marker.example`, qui n'a rien changé.
> 3. Sans origine figée, il retombe sur les en-têtes, où le protocole **vaut `https` par défaut**. Un navigateur sur `http://localhost:4173` se voit donc refuser comme s'il venait d'un autre site.
>
> **Correctif** : poser `PROTOCOL_HEADER=x-forwarded-proto` (et `HOST_HEADER=x-forwarded-host` si le proxy réécrit l'hôte). ⚠️ **À ne poser que derrière un proxy qui écrit réellement ces en-têtes** : exposé en direct, un client pourrait les forger et choisir l'origine que le contrôle CSRF compare. Le reverse proxy retenu est **nginx**, natif sur le VPS et non un conteneur (`deployments/nginx.conf`, Étape 7) — à la différence de certains reverse proxies, nginx **n'ajoute aucun `X-Forwarded-*` de lui-même** : ce fichier les pose explicitement (`proxy_set_header X-Forwarded-Proto $scheme;` etc.), une propriété qui vivait dans la configuration par défaut du proxy et vit maintenant dans une ligne qu'on peut oublier — d'où la vérification dédiée au runbook (`docs/deploy.md`).
>
> `ORIGIN` reste requise — better-auth s'en sert comme `baseURL` et rejette une requête dont l'`Origin` diffère (§11) — mais elle ne dit plus rien à adapter-node. Deux mécanismes, une seule valeur, et c'est la confusion entre les deux qui cachait la panne.

> ⚠️ **`BODY_SIZE_LIMIT` doit être relevé, sinon les pièces jointes sont refusées en production.** adapter-node refuse par défaut un corps de requête au-delà de **512 ko** — vérifié dans sa documentation — donc un fichier de 5 Mo repart en **413 avant que la moindre ligne de l'application ne tourne**. À poser au moins au niveau du plafond par fichier de `lib/config/attachments.ts`, avec de la marge pour le reste du corps multipart (`16M` dans `.env.example`).
>
> ⚠️ **`node build` ne lit pas `.env`** — c'est Vite qui le faisait en développement. Toutes les variables du §11 doivent être fournies par l'unité systemd ou le conteneur. Une absence n'est pas silencieuse (les schémas Zod du §11 arrêtent le démarrage), mais elle arrête le service, pas une requête.

- **Configuration LiteLLM** : image officielle **à version et digest épinglés** —
  `ghcr.io/berriai/litellm:v1.102.0@sha256:32cfd7a427f6470033b4dcc9e75dfbea2aa32dbc298b0b511a40e962ce818362`
  (résolu et construit avec succès pendant l'Étape 5bis ; `docker manifest inspect` en
  produit un nouveau si la version bouge). ⚠️ Au moment de ce pin, l'image et le tag git
  `v1.102.0` existaient sans note de release GitHub associée — les tags rc/dev de BerriAI
  précèdent régulièrement la publication finale de quelques jours. 1 488 commits d'écart avec
  `v1.101.0`, et tout ce dont dépendent les hooks (les trois `call_type`, le contrat
  d'exception d'`async_pre_call_hook`, les champs de `StandardLoggingPayload`,
  `original_response` toujours hors de `redact_messages.py`) re-vérifié inchangé contre cette
  image avant le pin — et rejoué en direct (`curl`) après. ⚠️ **Le tag `main-vX.Y.Z` du format historique
  n'existe plus sur ghcr.io** — seule la forme `vX.Y.Z` d'une release est publiée. Le
  `Dockerfile` (`litellm-proxy/Dockerfile`) ajoute `asyncpg` via une image `uv` elle-même
  épinglée tag+digest, montée uniquement pour son binaire (`--mount=from=…,source=/uv`, donc
  hors de l'image finale) — mesuré sur l'image de base : Wolfi, Python 3.13, un venv à
  `/app/.venv` déjà en tête de `PATH`, `psycopg` présent en transitif mais sans
  `psycopg_pool`, ce qui motive `asyncpg` plutôt que de dépendre de ce transitif. Expose les
  trois surfaces (`/v1/responses`, `/v1/chat/completions`, `/v1/messages`), déclare chaque
  modèle avec son `model_name` client et son `litellm_params.model` amont (§8.1), monte les
  deux hooks Python depuis `litellm-proxy/`. **Provisionner une base Postgres dédiée** à
  LiteLLM, distincte de celle que gouverne drizzle-kit (§2). `/health` n'est pas utilisé et ne
  doit pas l'être (§8.1ter) ; seuls `/health/readiness` et `/health/liveliness`, gratuits,
  servent à surveiller le proxy.
- **Infrastructure (Étape 7)** : VPS auto-géré (pas de plateforme managée), `docker-compose.prod.yml` orchestrant web, ingestion, LiteLLM, deux Postgres distincts (`postgres-app`, `postgres-litellm`), Inngest self-hosted et Valkey. **Le reverse proxy n'est pas un de ces conteneurs** : nginx 1.30.x tourne nativement sur le VPS, installé et piloté par aaPanel (qui gère aussi les certificats Let's Encrypt une fois un site créé) — décision reprise en cours de Phase 7, le dépôt ne livre donc aucune image de proxy mais une configuration de site, `deployments/nginx.conf`, à transplanter dans l'installation existante (`docs/deploy.md`). Chaque service Docker publie son port sur `127.0.0.1` uniquement (`web` 3000, `ingestion` 3001 — seul `/webhooks/dodopayments` y va —, `litellm` 4000, Inngest UI 8288 par tunnel SSH) ; nginx les joint comme n'importe quel autre process du même hôte. ⚠️ **C'est la liaison sur la boucle locale qui protège, pas `ufw`** : Docker écrit ses règles dans la chaîne `DOCKER-USER`, traversée avant `INPUT` d'ufw — un port publié en `0.0.0.0` serait joignable depuis Internet malgré un pare-feu fermé.

  ⚠️ **Le contexte de build doit exclure `node_modules` — c'est une condition de correction, pas d'hygiène.** Les symptômes d'abord, parce qu'ils sont réels et reproductibles : sans `.dockerignore` à la racine, `bun install` laisse dans l'image un répertoire de liens symboliques *par fichier* dont chaque cible vaut son propre nom (`.env -> .env`, rien ne résout) ; `vite build` échoue alors sur `Rolldown failed to resolve import "@teggrouter/db"` pour `apps/web`, et l'image `apps/ingestion` — qui n'a pas d'étape de build pour crier — se construit en vert puis plante au premier `import` avec `Cannot find module '@teggrouter/shared/email'`.

  **Ce dépôt a d'abord attribué cela à « un bug du lieur `file:` de Bun propre à BuildKit ». C'était faux**, et la correction vaut d'être écrite : rien dans BuildKit n'était en cause. Il n'existait aucun `.dockerignore`, donc `COPY apps/web apps/web` embarquait le `node_modules` de **l'hôte**, où les liens `file:` de Bun pointent vers des chemins **absolus** (`/home/<user>/…/packages/shared/…`) qui n'existent pas dans le conteneur. C'est exactement pourquoi « la même installation sur l'hôte fonctionne » : sur l'hôte ces chemins résolvent. Et `bun install` relancé par-dessus un lien symbolique **préexistant** en réécrit la cible avec son propre nom de fichier au lieu de le remplacer — d'où `.env -> .env`. Les ~25 lignes de `rm -rf` + `ln -s` que portaient les deux Dockerfiles soignaient le symptôme ; elles ont été supprimées au profit du `.dockerignore`, qui supprime la cause (et ramène le contexte de 900 Mo à ~3 Mo).

  Deux pièges mesurés en le corrigeant, notés pour qui voudra « ranger » ces fichiers plus tard. **`bun install --linker=isolated` ne doit pas être utilisé** : il relocalise les paquets dans un store adressé par contenu, où le `export * from '../../shared/src/index'` de `packages/db/src/shared.ts` — une échappée relative délibérée hors du paquet — ne résout plus, et l'échec n'apparaît qu'à l'exécution. **Les `COPY` de sources ne peuvent pas descendre sous les `bun install`** pour améliorer le cache : le lieur `file:` de Bun ne reflète que les fichiers présents au moment de l'installation, donc `src/` ne serait jamais lié. L'entrelacement `COPY`/`RUN` paquet par paquet est le compromis correct.

  ⚠️ **Mesuré, pas supposé, que `bun install --production` laisse un serveur démarrable** malgré `better-auth`, `drizzle-orm` et `postgres` déclarés en `devDependencies` d'`apps/web` : `bun install` installe les `peerDependencies` d'un paquet `file:` **dans le node_modules du consommateur**, donc `drizzle-orm`/`postgres` (peerDependencies de `@teggrouter/db`) atterrissent dans `apps/web/node_modules` même si `apps/web` ne les déclare que comme devDependencies. `better-auth`, lui, n'est peerDependency de rien — mais le build SSR de Vite l'inline dans les chunks compilés indépendamment de `ssr.noExternal` (qui ne liste que `@teggrouter/db`, `@teggrouter/shared`, `evlog`) : il n'apparaît jamais comme un `require` au runtime, donc son absence de `node_modules` ne casse rien. Vérifié en installant `--production` dans une copie isolée et en démarrant le serveur construit contre un vrai Postgres avant d'écrire cette section — pas en lisant le code des trois paquets et en devinant.

  ⚠️ **evlog, sous l'utilisateur non-root de chaque image, trouve son répertoire de logs par défaut non accessible en écriture et se désactive silencieusement** (un seul avertissement au boot, puis plus rien) — mesuré en démarrant l'image construite. Les deux Dockerfiles créent et `chown` `.evlog/logs` (et, tant que Resend/R2 ne sont pas provisionnés, `.mail`/`.storage`/`.telegram`) avant de changer d'utilisateur ; `docker-compose.prod.yml` monte un volume par-dessus `.evlog/logs` pour que les logs survivent à un redémarrage de conteneur.
- Une seule instance SvelteKit — les migrations tournent dans le hook `init` de `hooks.server.ts` (une fois au démarrage, pas par requête), via **`runMigrations()` exporté par `@teggrouter/db`**. La fonction vit dans le paquet et non dans l'app : `packages/db` garde son propre `node_modules`, donc un `migrate()` importé depuis `apps/web` est une *autre classe* et TypeScript le refuse à juste titre.
- **Image Docker** : les fichiers de migration sont lus sur disque au runtime et ne sont pas embarqués par `vite build`. L'image doit copier `packages/db/migrations` en plus de la sortie de build.
- ⚠️ **`DB_MIGRATIONS_DIR` est obligatoire en production**, découvert en exécutant réellement le build : `ssr.noExternal` inline `@teggrouter/db` dans le bundle serveur, donc `import.meta.url` désigne le bundle et le chemin dérivé pointe dans le vide (`Can't find meta/_journal.json file`). En développement le chemin dérivé reste correct. `runMigrations()` échoue désormais avec un message qui nomme la variable plutôt qu'avec l'erreur brute de drizzle.
- Service d'ingestion déployé séparément (même VPS ou VPS dédié selon la charge), dépendance uniquement à la DB partagée.
- **Premier compte admin** : `bun run create-admin` (depuis `apps/web`) exécute `scripts/create-admin.ts`, qui crée le compte avec `role = "admin"` à partir de `ADMIN_DEFAULT_EMAIL`/`ADMIN_DEFAULT_PASSWORD`, en attente d'enrôlement TOTP à la première connexion — à lancer une fois après le premier déploiement, avec changement du mot de passe par défaut recommandé immédiatement après.
- Toujours `test_mode` DodoPayments en développement, bascule explicite en `live_mode` en production.
- **Sauvegarde/reprise après sinistre** (Postgres, VPS) : gérée directement par Eric, hors périmètre de ce document.

---

# Partie II — Feuille de route

| Jalon | Contenu | Sortie attendue |
|---|---|---|
| **J1 — Socle** | SvelteKit + remote functions + Drizzle + migrations + better-auth (Google, rôles user/moderator/admin) + hooks (session, ban) + evlog câblé | Un utilisateur peut se connecter, une session persiste, un compte banni est bloqué, les logs applicatifs sortent |
| **J2 — Pages publiques & légal** | Accueil, pricing, politique de remboursement, CGU/CGV, confidentialité, fair use, FAQ, index des docs d'intégration | Le site public est consultable, le cadre légal et l'engagement "pas d'entraînement sur vos données" sont visibles |
| **J3 — Catalogue de modèles & clés API** | `models.remote.ts`, `api-keys.remote.ts`, LiteLLM admin, catalogue public avec fiches rendues en markdown (mdsvex) et gabarit de rédaction | Un utilisateur peut créer/révoquer une clé ; un visiteur peut parcourir le catalogue avec de vraies fiches modèle |
| **J4 — Crédits (sans paiement réel)** | `user_billing`, `credit_adjustments`, `credits.remote.ts` | UI de crédits fonctionnelle sans dépendre du paiement |
| **J5 — Paiement réel & socle de facturation** | `checkout.remote.ts` + `@dodopayments/sveltekit`, webhook + créditation côté ingestion ; ~~`billing_pricing` + `packages/shared/src/pricing.ts`~~ **fait en avance** (Étape 5bis.1-3) et reprise du texte public (Étape 5ter, partielle) | Achat réel (test_mode) de bout en bout. **Plus rien ne bloque la facturation à l'usage** : elle ne dépend plus d'un champ fournisseur mais d'une grille locale (§8.1bis), donc elle est livrable dès J6 |
| **J6 — Usage, Uptime & Performance** | Ingestion LiteLLM, uptime dérivé de `usage_events` et contrôle global de disponibilité (§8.1ter), `usage.remote.ts` | Usage réel visible, uptime reflétant ce que les utilisateurs ont vécu, et aucune requête d'inférence dépensée à le mesurer |
| **J7 — Support utilisateur** | `support.remote.ts`, `attachments.remote.ts` côté `(app)` | L'utilisateur peut ouvrir un ticket et échanger, y compris pièces jointes |
| **J8 — Docs d'intégration par outil** | Priorité **Codex, Cursor, Zed**, puis les autres outils | Guides complets pour les trois outils prioritaires |
| **J9 — Admin & modération** | Auth staff (TOTP obligatoire admin + moderator), `(admin)/admin/support` (réponse aux tickets, escalade modérateur→admin plutôt que ban direct), gestion users/paiements/stats/modèles (admin), ajustement de crédit additif avec raison, annonces diffusées, export RGPD à la demande, notifications in-app (ajustements, recharges, annonces) | Le staff répond au support, un admin gère la plateforme, un modérateur a un accès strictement scopé et escalade au lieu de bannir |
| **J10 — Observabilité, notifications & conformité** | evlog (drain fichier local), notification Telegram (canal unique) sur nouveau ticket, e-mails Resend (confirmation d'achat, solde bas à 90%, opt-in marketing), suppression de compte en libre-service | Le staff est notifié en temps réel, les utilisateurs reçoivent les e-mails attendus avec consentement marketing respecté, aucun contenu de prompt n'est jamais conservé |
| **J11 — Durcissement** | E2E complets, monitoring/alerting, script `create-admin` documenté, revue de sécurité | Plateforme prête pour un vrai trafic payant |

---

# Partie III — Schéma directeur d'implémentation

## Étape 0 — Fondations transverses
1. Monorepo `apps/web` / `apps/ingestion` / `packages/db`, sans workspace manager : chaque service déclare `"@teggrouter/db": "file:../../packages/db"` et s'installe séparément, `packages/db` en premier (voir §2).
2. ~~Schéma Drizzle complet (§5)~~ — **fait.** 13 tables métier plus `two_factor`, migrations `0001_business_schema` et `0002_drop_scaffold_task` appliquées. Contraintes d'idempotence (`request_id`, `dodo_payment_id`) vérifiées en base.
3. Contrats d'event Inngest, y compris `support_message.created`, `credit_balance.low`.
4. Provisionner Postgres, LiteLLM (Docker), DodoPayments (test_mode), bucket(s) R2, compte Resend, bot Telegram.

## Étape 1 — Service web (SvelteKit), socle
1. Init SvelteKit + Svelte 5, remote functions activées.
2. Design tokens CSS, composant `Tabs`, mise en route de Storybook (stories colocalisées avec les composants `ui/`).
3. Drizzle + `migrate()`.
4. better-auth : `emailAndPassword` (fermé à l'inscription), rôles `user`/`moderator`/`admin` et `twoFactor` sont **faits** à l'Étape 0.2. Reste **Google**, laissé de côté faute de `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` provisionnés (Étape 0.4) — il n'ajoute ni table ni colonne, seulement des lignes `account`.
5. `hooks.server.ts` : session + ban ; `(admin)/+layout.server.ts` : rôle staff ; sous-gardes par section admin.
6. `evlog/sveltekit` dans `hooks.server.ts`, `evlog/vite` dans `vite.config.ts`.
7. Layout global, `Navbar`, `SystemBanner`, `Footer` (liens légaux).
8. `scripts/create-admin.ts` + script `package.json`, exécuté une fois pour créer le premier compte admin. **Doit passer par `admin.createUser`** : `signUpEmail` est fermé par `disableSignUp` (§3).

## Étape 2 — Pages publiques & légal
1. Accueil, pricing.
2. `/refund-policy`, `/terms`, `/privacy` (avec la clause "pas d'entraînement sur vos données"), `/fair-use-policy`, `/faq` (reprenant la même clause).
3. `/docs/integrations` : index + config statique `lib/config/integrations.ts`, contenu minimal à ce stade.

## Étape 3 — Catalogue de modèles & clés API
1. Wrapper LiteLLM admin.
2. `models.remote.ts` : `listModels`, `getModel`, `getModelDoc`.
3. `lib/server/content/render-model-doc.ts` (mdsvex, mode markdown), `lib/config/model-doc-template.md`.
4. Pages `(marketing)/models` et `[slug]` avec `ModelDescriptionBody` + `Tabs` (Uptime/Performance en placeholder jusqu'à l'étape 6).
5. `api-keys.remote.ts`, page `(app)/api-keys`.

## Étape 4 — Crédits, version statique
`credits.remote.ts` sur `user_billing` et `credit_adjustments`, page `(app)/credits`. `getBalanceHistory` doit fusionner achats et ajustements dès le départ — avec le solde mutable, l'historique est un `UNION` de `credit_purchases` et `credit_adjustments`, pas un simple `SELECT`.

## Étape 5 — Paiement (checkout)
Inchangé.

## Étape 5bis — Socle de facturation

**Préalable à l'Étape 6 : sans lui le service d'ingestion ne peut facturer strictement rien.**
**Points 1 à 3 : faits.** Reste le point 4, l'écran admin (§7.3).

1. ~~Table `billing_pricing` + colonne `usage_events.pricing_id`~~ — **fait.** Migration
   `0003_billing_foundation`, qui ajoute aussi `provider_health_checks`, `models.family` et
   `models.api_surfaces` (§5), et charge la grille initiale en même mouvement (point 3).
2. ~~`lib/pricing.ts` : `tierFor`, `creditsFor`, `billableTokens`, `evaluate`,
   `recommendSaleTiers`~~ — **fait**, dans `packages/shared/src/pricing.ts` et non
   `apps/web/src/lib/pricing.ts` (voir la note ci-dessous). Pur, sans accès base, testé
   unitairement — bornes exactes (9 999/10 000/10 001, 100 000/100 001), tokens d'outils qui
   font changer de tranche, divergence de `total_tokens`, refus d'une grille dont une tranche
   dépasserait une borne fournisseur.
3. ~~Grille initiale chargée en base, forfaits mis à jour~~ — **fait.** La migration insère la
   grille 2.7/13/100 cauris → 3.5/16/125 crédits ; `packages/shared/src/packs.ts` porte
   8 000/20 000/34 000 credits (320/333/340 crédits par dollar).
4. `admin-billing.remote.ts` + la route `(admin)/admin/billing` (§7.3) — reste à faire.

> **Tranché : quatrième paquet.** Le service d'ingestion et l'écran admin partagent
> `@teggrouter/shared`, lié en `file:` depuis `apps/web`, `apps/ingestion` **et** `packages/db`.
> Un lien `file:` imbriqué (db → shared, alors que web → db est lui-même un `file:`) casse
> `bun install` — mesuré, pas supposé : les deux chaînes de chemin relatif qui atteignent le
> même répertoire (`file:../../packages/shared` depuis web, `file:../shared` depuis db)
> diffèrent, et Bun refuse de résoudre la seconde dès que web installe l'arbre complet.
> `packages/db` importe donc `@teggrouter/shared` par un chemin relatif plutôt que par une
> dépendance déclarée — détaillé dans `packages/db/README.md`. `@teggrouter/shared` expose
> aussi les constantes (`MODEL_FAMILIES`, `API_SURFACES`, `USAGE_STATUSES`…), les contrats
> d'events Inngest et les drivers e-mail/Telegram (§2, §4).

## Étape 5ter — Reprise du texte public

**Construite en entier.** La grille de tranches rendait faux du texte déjà écrit et déjà en
ligne ; inventaire fichier par fichier, parce que le coût d'un oubli n'est pas un bug mais une
page publique qui contredit la facturation — et, pour `/terms`, un engagement contractuel qui
contredit le débit.

1. ~~La phrase « on facture ce que le fournisseur rapporte, nous ne calculons rien », en cinq
   exemplaires~~ — **fait** : `(marketing)/pricing/+page.svelte`, `(marketing)/faq/+page.svelte`,
   `components/models/ModelPricingTab.svelte`, `(marketing)/terms/+page.svelte` et
   `(app)/usage/+page.svelte` portent désormais l'argument qui la remplace (§1 — la tranche ne
   punit pas le gros contexte), sourcé depuis `pricing.remote.ts` (`getSaleGrid`) plutôt
   qu'écrit en dur.
2. ~~Le tarif au token explicite~~ — **fait** : le tableau « cost per million tokens » et ses
   colonnes Input/Output sont retirés de `/pricing`, remplacés par une table des tranches
   (`getSaleGrid().saleTiers`). ~~Les huit `pricing_note` du seed~~ — **fait** (Étape 5bis) : la
   migration `0003_billing_foundation` porte l'`UPDATE` explicite que le seed lui-même ne
   pouvait pas fournir, et le catalogue seedé ne porte plus de chiffre par token du tout.
3. ~~L'ancienne règle inscrite dans l'UI~~ — **fait** : `UsageSummary.svelte`, `UsageTable.svelte`,
   `TicketContextPanel.svelte`, `UserDetailPanel.svelte` et `GlobalStatsCards.svelte` ne
   présentent plus l'absence de coût comme « the provider reported none ». Le tiret/la note
   signale désormais qu'une requête a échoué ou que sa tranche n'a pas pu être résolue
   (§8.1bis) — et, dans `GlobalStatsCards`, le cas où *toutes* les réussites d'une plage sont
   sans coût est reclassé d'« état normal, pas encore facturé » à alerte visuelle (`--danger`) :
   sous la grille par tranche, ce cas ne peut plus arriver sans que la grille elle-même soit
   cassée.
4. ~~Les valeurs de forfait~~ — **fait** (Étape 5bis) : déplacées dans
   `packages/shared/src/packs.ts`, 8 000 / 20 000 / 34 000 crédits, 320 / 333 / 340 par dollar
   publié sur `/pricing`.
5. ~~Les deux clauses contractuelles de `/terms`~~ — **fait**, rédigées au mot près : débit sur
   la grille teggrouter en vigueur, jamais sur un montant tiers ; absence de grand-père sur un
   reprix, avec préavis par la cloche.
6. **`(marketing)/home.e2e.ts`** — vérifié plutôt que réécrit : l'accueil ne portait déjà aucune
   des phrases obsolètes ci-dessus (« You pay in credits » y est générique), donc rien n'y
   cassait et le test reste inchangé.

**Au-delà de l'inventaire d'origine**, découvert en réécrivant :

- **`/privacy` et `/fair-use-policy`** portaient encore « archivé/supprimé après 90 jours »,
  contredisant la décision inversée du §8.7 (rien n'est jamais écrit). Réécrites en « non
  stocké » ; la clause d'entraînement de `/privacy` et la réponse FAQ correspondante sont
  recentrées sur ce que teggrouter fait seul — l'ancienne version engageait le fournisseur
  amont en son nom sans sa politique écrite (§7.1, §8.7), ce que ni l'une ni l'autre ne
  cherchent plus à faire.
- **Catalogue** : `getModel(slug)` était un `db.select()` sans projection (expédiait
  `litellm_model_name`, `is_active`, `reference_docs`, les horodatages à un visiteur anonyme) —
  projeté explicitement, au même modèle que `listModels()`. `family`/`api_surfaces`/
  `is_available` (colonnes posées à l'Étape 5bis, jamais lues ni écrites depuis) gagnent une
  UI complète : filtre par famille sur `/models`, badge « Unavailable », deux `<form>`
  distincts sur `ModelToggleRow` (`setModelActive`, `setModelAvailable`), et
  `ModelSurfacesEditForm`/`saveModelSurfaces` sur l'éditeur admin. `ModelIntegrationTab` liste
  les trois endpoints (`API_SURFACE_PATHS`) filtrés à `api_surfaces`, badge « Native » sur
  `FAMILY_NATIVE_SURFACE[family]`.
- **Uptime et Performance** (§8.1ter) : `getModelUptime`/`getModelPerformance` (`models.remote.ts`)
  et `listAdminModels`/`listModels` lisent désormais `usage_events` (`answered = BILLED_STATUSES`,
  latence en `percentile_cont(...)::int` calculé en SQL) au lieu de `model_health_checks`, droppée
  par la migration `0005_drop_model_health_checks` (`DROP TABLE ... CASCADE`).
- **Format de clé résolu** (§8.1, noté « à corriger à l'Étape 5ter ») : `server/litellm/index.ts`
  mint désormais le secret lui-même (`sk-tgr_<32 hex>`), passé à `/key/generate` en paramètre
  `key` et vérifié identique en retour plutôt que lu depuis la réponse. `lib/config/integrations.ts`
  ne montre plus `tgr_your_key_here` (faux dans les deux emplacements où il apparaissait) et le
  guide Codex pose `wire_api = "responses"` explicitement (§8.1 — Codex ne bascule pas toujours
  dessus tout seul pour un fournisseur personnalisé).
- **Passe Impeccable sur les interfaces touchées** (captures desktop/mobile réelles contre le
  build de production) : la colonne « Pricing » de `/models` répétait mot pour mot, sur chaque
  ligne, la note générique posée par la migration `0003_billing_foundation` — redondant sur
  desktop, et sur mobile la table débordait franchement (lignes hautes de 6 à 8 lignes, en-têtes
  tronqués). Remplacée par une colonne « Family » (badge, cohérente avec le filtre ajouté cette
  étape), avec une seule phrase de renvoi vers `/pricing` sous la table plutôt que répétée par
  ligne. Même redondance corrigée sur `ModelPricingTab` : la note du modèle et la phrase
  d'explication du tier grid disaient presque la même chose l'une sous l'autre ; la seconde ne
  s'affiche plus que lorsque `pricingNote` est absent.

Vérification finale (grep sur `apps/web/src`, `PRODUCT.md`, `packages/db/src`) : `per million`,
`provider reports`, `without a cost from the provider` — zéro occurrence. `90 days` ne laisse que
le bouton de plage de `usage.e2e.ts` (un filtre de dates, sans rapport avec l'archivage).

## Étape 6 — Service d'ingestion (ElysiaJS + Bun), socle
1. Init Elysia + Bun, `evlog/elysia`.
2. `serve()` Inngest : `sync-usage-events`, `process-payment`, `record-failed-payment`.
3. `POST /webhooks/dodopayments` : vérifie signature + enveloppe + accord montant/devise/pack, puis émet `payment/succeeded`/`payment/failed` — ne débite jamais en ligne.
4. **Calcul de la tranche et débit** (§8.1bis) : assiette `input + output + Σ tool_usage`, lue depuis le payload brut et non depuis l'objet normalisé par LiteLLM ; débit sur `status in ('success', 'incomplete')` seulement ; `pricing_id` renseigné ; alerte si le `total_tokens` du fournisseur diverge de `input + output`.
5. Cron `check-provider-health` → `provider_health_checks`, et `reconcile-spend-logs` contre la base LiteLLM (§8.1ter, §8.4). **Aucune sonde par modèle** : l'uptime se dérive de `usage_events`.

## Étape 7 — Usage, Uptime & Performance
Inchangé — écriture `usage_events` enrichie (latence/statut), branchement des onglets Uptime/Performance.

## Étape 8 — Support (utilisateur + staff) & docs d'intégration par outil
1. `attachments.remote.ts`, `support.remote.ts` côté `(app)`.
2. `admin-support.remote.ts` : `listSupportTickets`, `getSupportTicket`, `replyToTicket`, escalade.
3. Pages `(admin)/admin/support` et `[ticketId]` (accès admin + moderator), composant `AdminTicketThread` partagé avec `support/TicketThread`.
4. Fonction Inngest `notify-support-telegram` sur `support_ticket.created`/`support_message.created`/`support_ticket.escalated`.
5. Contenu complet de `lib/config/integrations.ts` en priorisant **Codex, Cursor, Zed**, puis les autres outils.
6. Finalisation des pages `/docs/integrations/[tool]`.

## Étape 9 — Admin & modération
1. Rôles `moderator`/`admin` finalisés avec sous-gardes par section ; action « Signaler à un admin » côté modérateur (pas de `banUser` disponible pour ce rôle).
2. Les modules `admin-*.remote.ts` (§4, éclatés par domaine) : `listUsers`, `getUserDetail`, `listPayments`, `getStats`, `banUser`/`unbanUser`, `addCreditAdjustment` (**montant signé**, `reason` et `label` obligatoires), `toggleModel`, `updateModelDoc`, `setPassword`, `exportUserData`, `sendAnnouncement`.

3. `notifications.remote.ts` (`listNotifications`, `markAsRead`) — déclenché par `addCreditAdjustment`, la confirmation de recharge (§8.6), et `sendAnnouncement`.
4. Pages `(admin)/admin/users`, `[userId]` (avec `CreditAdjustmentForm` et `ExportUserDataButton`), `payments`, `stats`, `models` (+ `[slug]/edit`), `announcements`, `settings/security`.
5. `NotificationBell` dans le layout `(app)`.
6. `settings.remote.ts` (`getAccountSettings`, `updateMarketingOptIn`, `deleteAccount`, changement de mot de passe) et page `(app)/settings` : opt-in marketing, suppression de compte (révocation clés LiteLLM, crédits forfaités).

## Étape 10 — Observabilité, notifications & conformité
1. Configuration d'`evlog/fs` (drain fichier local, décision actée) sur les deux services.
2. `resend` : e-mail de confirmation d'achat (+ notification in-app, §8.6), e-mail de solde bas (fonction `check-low-balance-and-notify`), reset de mot de passe staff côté SvelteKit/better-auth ; respect de `marketing_opt_in` pour tout envoi marketing.
3. ~~Archivage R2 des prompts/réponses~~ — abandonné (§8.7) : le callback LiteLLM n'envoie que des compteurs, aucun contenu n'est jamais écrit. Rien à faire à cette étape.

## Étape 11 — Durcissement
1. Suite E2E complète (parcours anonyme, utilisateur, modérateur, admin).
2. Monitoring/alerting : webhooks en échec, désynchronisation Inngest, erreurs LiteLLM, fournisseur injoignable (§8.1ter), échecs d'envoi Telegram/Resend, tentatives de connexion staff échouées.
3. Bascule `test_mode` → `live_mode` DodoPayments, revue de sécurité complète, vérification que LiteLLM n'écrit aucun contenu de prompt (`turn_off_message_logging` actif, §8.7).
