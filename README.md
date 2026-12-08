# GitWatch — front Angular

Front d'un SaaS de surveillance de dépôts GitHub : vitrine publique, inscription, puis application.
Modèle : **1 compte = 1 tenant** (l'espace de travail de l'utilisateur, créé à l'inscription).
Les données viennent de **Supabase** (Auth + Postgres + Realtime), protégées par la RLS.
Les écritures que la RLS interdit au client (ajout d'un dépôt, relance d'analyse) passent par la **Gateway**.
Le front n'appelle **jamais N8N**.

```
Angular ──(supabase-js, RLS)──► Supabase
   └────(JWT Supabase)────────► Gateway ──► N8N ──► LLM
```

## Lancer

```bash
npm install
# renseigner dans src/environments/environment.development.ts (et environment.ts pour la prod) :
#   supabaseUrl, supabaseKey (clé *publishable*), gatewayUrl.  Jamais la clé service_role.
npm start        # http://localhost:4200
```

Dans Supabase (Authentication › URL Configuration) : *Site URL* = `http://localhost:4200` en dev, et ajouter les
*Redirect URLs* utiles. Si la confirmation d'e-mail est activée, l'inscription affiche « Vérifiez votre boîte mail ».

## Parcours et routes

| Route | Accès | Contenu |
|---|---|---|
| `/` | public | accueil marketing |
| `/pricing` | public | plans Free / Pro / Team (chiffres indicatifs : `core/data/plans.ts`) |
| `/signup` | invités | inscription : nom, **nom de l'espace**, email, mot de passe (`?plan=` pré-sélectionne un plan) |
| `/login` | invités | connexion |
| `/app` | connecté | dashboard |
| `/app/repositories`, `/app/profile`, `/app/settings` | connecté | dépôts, profil, paramètres |

Un utilisateur connecté qui ouvre `/login` ou `/signup` est renvoyé vers `/app`.

## Structure

```
src/app/
├── core/
│   ├── models/      types (GitEvent, Analysis, Repository, User, AppSettings…)
│   ├── data/        plans (Free / Pro / Team)
│   ├── guards/      authGuard, guestGuard
│   └── services/    SupabaseService (client), AuthService, EventsService (+ Realtime), SettingsService,
│                    GatewayService (appels authentifiés à la Gateway)
├── layout/          Shell (application), PublicShell (vitrine)
├── shared/          Badge, TimeAgoPipe
└── features/
    ├── public/          accueil, tarifs
    ├── auth/            connexion, inscription
    ├── dashboard/       page + stats-cards, event-filters, event-list, event-detail
    ├── repositories/    gestion des dépôts surveillés
    ├── profile/         compte : infos, mot de passe, déconnexion
    └── settings/        thème, densité, langue, notifications, dashboard
```

Bonnes pratiques appliquées : composants standalone, `ChangeDetectionStrategy.OnPush`, signals
(`signal`, `computed`, `input`, `output`), `inject()`, nouveau control flow (`@if`, `@for`, `@switch`),
routes lazy-loadées, composants présentationnels vs page « conteneur », types stricts, accessibilité de base.

## Authentification

Supabase Auth : `signUp` (avec `display_name` et `workspace_name`, lus par le trigger `handle_new_user`),
`signInWithPassword`, `signOut`, `updateUser`. La session est restaurée au démarrage ; `authGuard` et `guestGuard`
attendent `AuthService.ready` avant de décider (pas de redirection vers `/login` à chaque F5). Le nom du tenant
et le rôle sont lus via `tenant_members` + `tenants(name)`.

Si Supabase est injoignable (projet en pause, erreur réseau ou 5xx), la connexion e-mail, l'inscription et le
bouton GitHub affichent « Le service est momentanément indisponible » au lieu d'une page d'erreur brute. Pour GitHub,
l'appli sonde `/auth/v1/health` avant de rediriger vers Supabase.

## Gateway (écritures protégées)

Appels `POST` authentifiés par `Authorization: Bearer <access_token Supabase>`, via `GatewayService`.
URL : `gatewayUrl` dans `src/environments/`. Les erreurs renvoient `{ code, message }` (message en français,
affiché tel quel). Contrats détaillés dans `BRIEF-IA-COLLEGUE.md` (§8).

| Action dans l'interface | Appel | Notes |
|---|---|---|
| Dépôts › « + Ajouter un dépôt » | `POST /repositories` `{ fullName, defaultBranch? }` | Réservé aux owners/admins ; limite de dépôts par offre. Renvoie l'URL du webhook et son **secret, affiché une seule fois**. |
| Détail d'un événement › « Relancer l'analyse » | `POST /events/:id/retry` | Actif seulement pour un événement en échec (`failed`). |

Le webhook GitHub se crée **à la main** pour l'instant (Settings › Webhooks du dépôt : URL, `application/json`,
secret, événements Push / Pull requests / Branch or tag creation). Le statut du webhook passe de `pending` à `ok`
après le `ping` de GitHub.

## Paramètres

Thème (clair / sombre / système), densité de la liste et filtre « non lus » par défaut sont **appliqués**.
Langue, seuil de notification et actualisation automatique sont **enregistrés** mais sans effet tant que
l'i18n, N8N et le temps réel ne sont pas branchés. Stockage : table `user_settings` (cache `localStorage`, clé `gitwatch.settings`, pour éviter un flash de thème).

## Données affichées ↔ base de données

| Affichage | Champ | Table |
|---|---|---|
| Titre, auteur, branche, lien GitHub | `title`, `author`, `ref`, `url` | `events` |
| Type (push / PR / branche) | `event_type` | `events` |
| Date de réception | `received_at` | `events` |
| Commits, fichiers, +/− lignes, n° de PR | `commits_count`, `files_changed`, `additions`, `deletions`, `pr_number` | `events` (ou dans `payload`) |
| Lu / non lu | `read` | à rattacher à l'utilisateur (`event_reads`) |
| Statut d'analyse | `status` (pending / done / failed) | `analyses` |
| Catégorie, urgence, labels, résumé | `category`, `urgency`, `labels`, `summary` | `analyses` |
| Modèle utilisé, date d'analyse | `model`, `created_at` | `analyses` |
| Dépôt, branche par défaut, actif, état webhook | `full_name`, `default_branch`, `active`, `webhook_status` | `repositories` |
| Nom du client | `name` | `tenants` |
| Utilisateur (nom, email, rôle) | `display_name`, `email`, `role` | `profiles` + `tenant_members` |
| Préférences (thème, densité, notifications…) | `theme`, `density`, `notify_min_urgency`… | `user_settings` |

## Limites actuelles

- **Plan par tenant** : la migration `20261208000000_tenant_plan.sql` ajoute `tenants.plan`, mais tant qu'elle n'est pas
  appliquée et lue par la Gateway, la limite de dépôts est la même pour tous (offre Free). Le front n'affiche pas
  de compteur « n / limite » ; un dépassement renvoie l'erreur `PLAN_LIMIT` de la Gateway.
- **Notifications e-mail** : les réglages (`email_notifications`, `notify_min_urgency`) sont enregistrés et la migration
  `email_notifications` prépare les fonctions SQL lues par N8N ; l'envoi lui-même est à construire côté N8N
  (contrat dans `BRIEF-IA-COLLEGUE.md` §7.1).
- « Appliquer les labels » reste désactivé (prévu en V2).
- Le webhook GitHub n'est pas créé automatiquement (token personnel ou GitHub App prévus).
- Le dashboard charge les 200 derniers événements (pas encore de pagination).
- Le temps réel suppose que `events`, `analyses` et `repositories` sont dans la publication `supabase_realtime`
  (migrations `init` et `realtime_repositories`).
- Pas encore de tests automatisés (unitaires ou e2e).
