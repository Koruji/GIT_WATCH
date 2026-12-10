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
| `/app/repositories`, `/app/members`, `/app/profile`, `/app/settings` | connecté | dépôts, membres, profil, paramètres |

Un utilisateur connecté qui ouvre `/login` ou `/signup` est renvoyé vers `/app`.

## Structure

```
src/app/
├── core/
│   ├── models/      types (GitEvent, Analysis, Repository, User, AppSettings…)
│   ├── data/        plans (Free / Pro / Team)
│   ├── guards/      authGuard, guestGuard
│   ├── errors/      messages en français, gestionnaires d'erreurs
│   └── services/    SupabaseService (client), AuthService, EventsService (+ Realtime), SettingsService,
│                    GatewayService (appels authentifiés à la Gateway), ToastService
├── layout/          Shell (application), PublicShell (vitrine)
├── shared/          Badge, popups (ToastHost), TimeAgoPipe
└── features/
    ├── public/          accueil, tarifs, page 404
    ├── auth/            connexion, inscription
    ├── dashboard/       page + stats-cards, event-filters, event-list, event-detail
    ├── repositories/    gestion des dépôts surveillés
    ├── members/         membres de l'espace et invitations
    ├── profile/         compte : infos, mot de passe, déconnexion
    └── settings/        thème, densité, langue, notifications, dashboard
```

Bonnes pratiques appliquées : composants standalone, `ChangeDetectionStrategy.OnPush`, signals
(`signal`, `computed`, `input`, `output`), `inject()`, nouveau control flow (`@if`, `@for`, `@switch`),
routes lazy-loadées, composants présentationnels vs page « conteneur », types stricts, accessibilité de base.

## Espaces collaboratifs

Un owner / admin invite une adresse e-mail depuis « Membres ». Aucun e-mail n'est envoyé : la personne se connecte
(ou s'inscrit) avec cette adresse et accepte l'invitation affichée dans l'application. Elle devient `member`, en
lecture seule, et garde son propre espace ; un sélecteur permet de passer de l'un à l'autre.
Migration requise : `supabase/migrations/20261210000000_workspace_invitations.sql`.

## Webhook automatique

À l'ajout d'un dépôt, si GitWatch n'a pas encore l'accès, l'application passe par GitHub (droit
`write:repo_hook`) puis termine l'ajout au retour. Le jeton, gardé le temps de l'onglet (`sessionStorage`),
est transmis à la Gateway qui crée le webhook. En cas d'échec, la configuration manuelle reste possible.

Réglages Supabase requis (Authentication) : activer **Allow manual linking** (comptes créés par e-mail) et
ajouter `http://localhost:4200/app/repositories` aux *Redirect URLs*.

## Authentification

Supabase Auth, par e-mail ou avec un compte GitHub (« Continuer avec GitHub »). E-mail : `signUp` (avec `display_name` et `workspace_name`, lus par le trigger `handle_new_user`),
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

Thème (clair / sombre / système), densité de la liste, filtre « non lus » par défaut et notifications e-mail
(activation + seuil d'urgence, lus par N8N) sont **appliqués**. La langue est **enregistrée** mais sans effet tant que
la traduction n'existe pas. Chaque modification affiche une popup de confirmation (ou d'échec). Stockage : table `user_settings` (cache `localStorage`, clé `gitwatch.settings`, pour éviter un flash de thème).

## Données affichées ↔ base de données

| Affichage | Champ | Table |
|---|---|---|
| Titre, auteur, branche, lien GitHub | `title`, `author`, `ref`, `url` | `events` |
| Type (push / PR / branche) | `event_type` | `events` |
| Date de réception | `received_at` | `events` |
| Commits, fichiers, +/− lignes, n° de PR | `commits_count`, `files_changed`, `additions`, `deletions`, `pr_number` | `events` (ou dans `payload`) |
| Lu / non lu | présence d'une ligne pour l'utilisateur | `event_reads` |
| Statut d'analyse | `status` (pending / done / failed) | `events` |
| Catégorie, urgence, labels, résumé | `category`, `urgency`, `labels`, `summary` | `analyses` |
| Modèle utilisé, date d'analyse | `model`, `created_at` | `analyses` |
| Dépôt, branche par défaut, actif, état webhook | `full_name`, `default_branch`, `active`, `webhook_status` | `repositories` |
| Nom du client | `name` | `tenants` |
| Utilisateur (nom, email, rôle) | `display_name`, `email`, `role` | `profiles`, Supabase Auth, `tenant_members` |
| Préférences (thème, densité, notifications…) | `theme`, `density`, `notify_min_urgency`… | `user_settings` |

## Base de données

Les migrations sont dans `supabase/migrations/` et **toutes sont appliquées** sur le projet Supabase : `init`,
`oauth_microsoft`, `tenant_plan`, `realtime_repositories`, `email_notifications`,
`n8n_storage` (schéma et rôles N8N).

## Limites actuelles

- **Plan par tenant** : la colonne `tenants.plan` existe. Reste à confirmer que la Gateway la lit (sinon la limite de dépôts est la même pour tous). Le front
  n'affiche pas de compteur « n / limite » ; un dépassement renvoie l'erreur `PLAN_LIMIT` de la Gateway.
- **Notifications e-mail** : opérationnelles (envoi par N8N via `claim_event_notification`, réception confirmée ;
  contrat dans `BRIEF-IA-COLLEGUE.md` §7.1).
- Le webhook GitHub n'est pas créé automatiquement (token personnel ou GitHub App prévus).
- Le dashboard charge les 200 derniers événements (pas encore de pagination).
- Le temps réel suppose que `events`, `analyses` et `repositories` sont dans la publication `supabase_realtime`
  (migrations `init` et `realtime_repositories`).
- Pas de test e2e navigateur réel (voir « Tests » : les tests fonctionnels simulent le réseau). La mise en page
  (défilement interne de la liste, détail au-dessus de la liste en mobile) n'est pas couverte par les tests : jsdom ne
  calcule pas la mise en page, à vérifier à l'œil.
- Fonctionnalités affichées mais non branchées : voir la section suivante.

## Fonctionnalités affichées mais non branchées

| Où | Ce que voit l'utilisateur | État réel |
|---|---|---|
| Base de données | `user_settings.auto_refresh_seconds` | Colonne inutilisée : le dashboard se met à jour par Realtime. |
| Paramètres › Langue | Français / English | Valeur enregistrée, **aucune traduction** (l'interface reste en français) : la traduction est prévue sur une branche dédiée. |
| Page Tarifs / inscription | Plans Free / Pro / Team, prix, `?plan=` | Affichage seul : le plan choisi n'est ni enregistré ni facturé ; `tenants.plan` vaut `free` pour tous. Les quotas affichés (20 dépôts, 2 000 analyses…) ne sont pas appliqués par le front. |
| Dépôts | Texte « supprimer le dépôt puis le recréer » (secret perdu) | **Aucun bouton de suppression** dans l'interface. |
| Dépôts | Statut du webhook | Affiché seulement ; mis à jour par la Gateway, pas de bouton « tester / revérifier ». |
| Profil | Rôles `admin` / `member` | Pris en compte pour le renommage de l'espace, mais **aucune invitation** de collègues : 1 compte = 1 tenant. |
| Modèle | `GitAuthor.avatarUrl`, interface `Tenant` | Définis, jamais utilisés. |

## Tests

```bash
npm test            # Vitest via `ng test` (jsdom), mode watch ; `npx ng test --no-watch` pour un passage unique
```

- **Unitaires** (`*.spec.ts` à côté du code) : services (`AuthService`, `EventsService`, `GatewayService`,
  `SettingsService`, `ToastService`), guards, pipe, utilitaire de messages d'erreur.
- **Fonctionnels** (`*.functional.spec.ts`) : vrais composants + vrais services, seul le réseau est simulé
  (`src/testing/fake-supabase.ts`). Parcours : dashboard (chargement, filtre, détail, relance, erreurs, temps réel),
  connexion / inscription, dépôts (ajout, secret du webhook, erreurs), profil, réglages, coque applicative, 404.
- **Accessibilité** (`src/app/accessibility.spec.ts`) : audit axe-core (WCAG 2.x A/AA) de chaque page. Le contraste des
  couleurs n'est pas mesurable sous jsdom : il a été calculé à part (texte ≥ 4,5:1 en thème clair et sombre).
- Pas de e2e navigateur : ils demanderaient un projet Supabase de test.

## Intégration continue

`.github/workflows/ci.yml` : à chaque PR et push vers `develop` / `main`, GitHub Actions lance `npm ci`
puis, dans l'ordre : formatage (`npm run format:check`), lint (`npm run lint`), tests avec couverture (`npm run test:ci`) et build
de production (Node 22). Avant de pousser : `npm run format && npm run lint`. Pour bloquer la fusion d'une PR dont la CI échoue :
GitHub › Settings › Branches › règle sur `develop` › « Require status checks » › `test-and-build`.
Le résultat des tests et la couverture s'affichent dans le résumé du run (onglet *Actions*) ; le rapport HTML détaillé
est téléchargeable dans les *Artifacts* (`coverage`, conservé 14 jours). La CI **échoue si la couverture passe sous 80 %** (lignes, instructions, fonctions ou branches ; réglage
`coverageThresholds` dans `angular.json`).
Pas encore de déploiement automatique (hébergeur du front à choisir).

## Accessibilité

Lien d'évitement et focus ramené sur le contenu à chaque changement de page, `aria-live` pour les résultats, erreurs de
formulaire reliées aux champs (`aria-describedby`, focus sur le premier champ invalide), états « non lu » et type
d'événement annoncés dans la liste, cibles tactiles ≥ 44 px, `prefers-reduced-motion`, `<html lang="fr">`.

## Gestion des erreurs

- Chargement : bandeau en ligne avec « Réessayer » (dashboard, dépôts) ; bandeau « temps réel interrompu » avec rechargement
  automatique au retour de la connexion ; erreur de profil / d'espace dans la coque applicative.
- Actions (lu / non lu, activer un dépôt, réglages, copie) : notification (`ToastService`) + annulation de la mise à jour
  optimiste.
- Formulaires : alerte en ligne avec le message de la Gateway / Supabase traduit (`toErrorMessage` : session expirée, droits
  insuffisants, trop de tentatives, service indisponible, hors ligne). Aucun message technique n'est affiché.
- Filets de sécurité : `GlobalErrorHandler` (erreur inattendue), échec de chargement d'une page (navigation), page 404.
