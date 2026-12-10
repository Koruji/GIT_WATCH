# GitWatch — contexte pour Claude Code

> Ce fichier est lu automatiquement par Claude Code à la racine du projet. Réponds en **français** (l'utilisateur est francophone). Voir aussi `README.md` (front en détail) et `BRIEF-IA-COLLEGUE.md` (contrat Gateway / N8N).

## 1. Le produit

**GitWatch** est un SaaS multi-tenant qui surveille des dépôts GitHub choisis. À chaque `push`, `pull_request` ou création de branche, l'événement est :
1. reçu par une **Gateway** (webhook GitHub) et stocké dans Supabase avec `status = 'pending'` ;
2. analysé par **N8N** + un LLM : catégorie (`bug|feature|refactor|docs|chore`), urgence (`low|medium|high|critical`), labels proposés, résumé ;
3. enregistré dans la table `analyses`, affiché en direct dans le **dashboard Angular**, et notifié par e-mail selon les réglages de chacun.

Projet d'un étudiant (Master 2 Full Stack) avec un collègue. L'utilisateur gère **Angular + Supabase**. Le collègue gère **N8N + Gateway**. **Ne fais pas leur travail** sauf demande explicite.

## 2. Architecture

```
Angular ──(supabase-js, RLS)──────► Supabase (Auth + Postgres + Realtime)
   └────(JWT Supabase)─► Gateway           ▲
GitHub ──webhook──────► Gateway ──► N8N ──► LLM / e-mail
                           └─────────┴─────┘
```

- Le **front lit et écrit Supabase directement** (sécurisé par la RLS). Il n'appelle **jamais** N8N.
- Il n'appelle la **Gateway** (`https://gitwatch-gateway.devaz.fr`) que pour ce que la RLS interdit : `POST /repositories` et `POST /events/:id/retry`.
- La Gateway écrit avec la clé `service_role`, N8N avec le rôle Postgres restreint `n8n_worker` (jamais `service_role`).
- **Espaces collaboratifs** : un compte a son propre tenant et peut en rejoindre d'autres comme `member` (lecture seule) sur invitation. Le front filtre sur l'espace affiché. Le trigger `handle_new_user` crée à l'inscription : profil, tenant (nom = `workspace_name`, sinon « Espace de <nom> »), appartenance `owner`, réglages.

## 3. Stack et conventions

- **Angular 22**, composants standalone, signals / `computed` / `input()` / `output()`, `ChangeDetectionStrategy.OnPush`, `@if/@for/@switch`, routes lazy, guards fonctionnels, formulaires réactifs, zoneless.
- `@supabase/supabase-js` ; configuration publique dans `src/environments/` (`supabaseUrl`, `supabaseKey` *publishable*, `gatewayUrl`).
- SCSS avec variables CSS ; thème clair/sombre via `data-theme`, densité via `data-density` sur `<html>`.
- **Jamais de HTML ni de CSS dans un fichier `.ts`** : chaque composant a ses fichiers `.html` (`templateUrl`) et `.scss` (`styleUrl`) à côté. Vérifié par ESLint.
- **Un dossier par composant** : `login/login.ts`, `login/login.html`, `login/login.scss`.
- TypeScript strict. Pas de `any`. Pas de logique métier dans les composants : elle va dans les services.
- Commandes : `npm install`, `npm start`, `npm run build`, `npm test` (`npx ng test --no-watch` pour un seul passage), `npm run lint` (ESLint), `npm run format` (Prettier).
- Libellés d'interface et commentaires en **français**.
- Git : une branche par sujet, PR vers `develop` ; CI GitHub Actions (`.github/workflows/ci.yml`) : formatage, lint, tests, build.

## 4. Structure du code (`src/app`)

| Chemin | Rôle |
|---|---|
| `app.routes.ts` | `''`, `pricing` (PublicShell) ; `login`, `signup` (guestGuard) ; `app` (Shell, authGuard) : dashboard (`''`), `repositories`, `members`, `profile`, `settings` ; `**` → 404 (dernière route) |
| `core/services/` | `supabase` (client), `auth` (e-mail + GitHub OAuth), `events` (lecture + Realtime), `settings`, `gateway`, `members` (membres et invitations), `toast` |
| `core/errors/` | messages d'erreur en français, gestionnaires global et de navigation |
| `core/models/`, `core/data/plans.ts`, `core/guards/` | types, plans Free / Pro / Team, `authGuard` / `guestGuard` |
| `features/` | `public/` (landing, pricing, 404), `auth/`, `dashboard/`, `repositories/`, `members/`, `profile/`, `settings/` |
| `layout/`, `shared/` | coques publique et applicative ; badge, popups, pipe `timeAgo` |
| `../testing/` | faux Supabase et données de test |

L'interface est **validée visuellement** par l'utilisateur : ne change pas le design sans demande.

## 5. Base de données Supabase

**Toutes les migrations sont appliquées** (confirmé le 10/12/2026).

| Migration | Contenu |
|---|---|
| `20261117000000_init.sql` | schéma, RLS, droits, trigger d'inscription, Realtime (`events`, `analyses`) |
| `20261117150000_n8n_storage.sql` | schéma `n8n`, rôles `n8n_user` / `n8n_worker`, `events.analysis_attempts` / `analysis_error` |
| `20261117180000_oauth_microsoft.sql` | noms fournis par OAuth, renommage du tenant (le fournisseur utilisé est GitHub) |
| `20261208000000_tenant_plan.sql` | `tenants.plan` (`free` / `pro` / `team`), non modifiable par le client |
| `20261208100000_realtime_repositories.sql` | `repositories` dans la publication Realtime |
| `20261208200000_email_notifications.sql` | `analyses.notified_at`, fonctions `claim_event_notification` / `release_event_notification` |
| `20261210000000_workspace_invitations.sql` | `tenant_invitations`, fonctions d'invitation et de gestion des membres |

> **Ne modifie jamais une migration appliquée.** Toute évolution = **nouveau fichier**, idempotent si possible, testé avant livraison.

Tables : `tenants`, `profiles`, `tenant_members`, `repositories`, `repository_secrets` (aucune policy), `events`, `analyses`, `event_reads`, `user_settings`, `tenant_invitations`.

Droits côté client (`authenticated`) : lecture filtrée par RLS (sauf `repository_secrets`) ; écriture seulement sur `event_reads` (insert/delete), `user_settings`, `repositories.active`, `profiles.display_name`, `tenants.name` (owner/admin), `tenant_invitations` (insert/delete, owner/admin).

## 6. État du projet

Fait : front branché sur Supabase (auth e-mail et GitHub, dashboard, lu/non lu, temps réel), ajout de dépôt et relance d'analyse via la Gateway, notifications e-mail (réception confirmée), gestion des erreurs, accessibilité, tests unitaires / fonctionnels / axe-core, CI.

Reste à faire :
- Gateway : accepter `tenantId` sur `POST /repositories` et réserver la relance aux owner/admin (brief §8).
- Confirmer que la Gateway lit `tenants.plan` pour la limite de dépôts.
- Création automatique du webhook GitHub : front prêt (OAuth `write:repo_hook`), **Gateway à faire** (brief §8.5).
- Suppression d'un dépôt depuis l'interface (l'écran la mentionne, aucun bouton).
- Traduction (la langue est enregistrée mais sans effet).
- Pagination (200 derniers événements).
- Hébergement et déploiement du front ; ajouter alors son URL au CORS de la Gateway et aux *Redirect URLs* Supabase.
- Tests e2e navigateur.
- Optionnel, à valider : réglages d'analyse IA par tenant (`tenant_settings`) ; paiement des plans.

## 7. Règles à respecter

- **Sécurité** : la clé `service_role` n'apparaît ni dans le front, ni dans N8N, ni dans Git. Aucun secret commité.
- **RLS** : ne la contourne pas côté client ; toute nouvelle table a la RLS activée, des policies et des `grant` **explicites** (le réglage « Automatically expose new tables » peut être coché ou non).
- **Schéma SQL** : nouvelle migration pour chaque changement, testée (pglite ou Postgres local) dans les deux configurations de droits.
- **Périmètre** : si le contrat de données change (enums, colonnes, droits, endpoints), mets à jour `BRIEF-IA-COLLEGUE.md` et signale-le.
- Ne change pas le design validé ; propose avant de changer l'ergonomie.
- Dis honnêtement ce que tu n'as pas pu tester.
