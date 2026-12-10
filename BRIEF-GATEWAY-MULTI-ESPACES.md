# GitWatch — évolution « multi-espaces » : ce que la Gateway doit changer

> Pour la personne en charge de la Gateway et de N8N (et son assistant IA). Complète `BRIEF-IA-COLLEGUE.md` (§8.4).
> Le front Angular et la base Supabase sont gérés par l'autre membre de l'équipe : ne les modifie pas.

## 1. Ce qui change

- Un owner ou admin peut inviter une personne par e-mail. Aucun e-mail n'est envoyé : la personne se connecte (ou s'inscrit) avec cette adresse et accepte dans l'application. Elle devient `member`, en lecture seule.
- **Un utilisateur peut donc appartenir à plusieurs espaces** (tenants). Il garde le sien.

Conséquence : **« le tenant de l'utilisateur » n'est plus unique.** Une route qui le déduit du seul JWT peut viser le mauvais espace sans erreur.

Rien à changer pour le webhook GitHub (le tenant vient du dépôt), le workflow N8N, les droits de `n8n_worker` ni les notifications (les membres invités les reçoivent via `claim_event_notification`). Aucun endpoint d'invitation n'est à créer.

## 2. À faire

### 2.1 `POST /repositories` : accepter et vérifier `tenantId`

```json
{ "fullName": "owner/repo", "defaultBranch": "main", "tenantId": "uuid" }
```

- `tenantId` est optionnel. Le front ne l'envoie que si l'utilisateur a plusieurs espaces.
- Présent : vérifier le format uuid (sinon `400 INVALID_BODY`), puis que l'utilisateur est `owner` ou `admin` **de ce tenant** (sinon `403 FORBIDDEN`). Ne jamais se rabattre sur un autre tenant.
- Absent : utiliser le tenant dont l'utilisateur est `owner`. S'il en possède plusieurs (impossible aujourd'hui, simple garde-fou), répondre `400 INVALID_BODY` (« Précisez l'espace de travail (tenantId). ») au lieu d'en choisir un.
- La limite appliquée est celle du plan du tenant visé (`tenants.plan`).
- Réponse `201` et format d'erreur `{ code, message }` inchangés.

### 2.2 `POST /events/:id/retry` : vérifier le rôle

Exiger `owner` ou `admin` sur le tenant **de l'événement**, sinon `403 FORBIDDEN`. Le front masque le bouton aux membres, mais seule la Gateway peut réellement l'interdire. Le reste est inchangé.

## 3. Tests avant de livrer

| Cas | Attendu |
|---|---|
| Un seul espace, sans `tenantId` | `201` |
| `tenantId` d'un espace où il est `member` | `403 FORBIDDEN` |
| `tenantId` d'un espace dont il n'est pas membre | `403 FORBIDDEN` |
| `tenantId` d'un espace où il est `owner` ou `admin` | `201`, dépôt créé dans cet espace |
| `tenantId` mal formé | `400 INVALID_BODY` |
| Plusieurs espaces dont un seul possédé, sans `tenantId` | `201`, dépôt créé dans l'espace dont il est `owner` |
| `owner` de deux espaces, sans `tenantId` | `400 INVALID_BODY` |
| Limite du plan atteinte sur l'espace visé | `403 PLAN_LIMIT` |
| Relance par un `member` | `403 FORBIDDEN` |
| Relance par un `owner` ou `admin` | `202` |

## 4. Pour information : le contrat base

Source de vérité : `supabase/migrations/20261210000000_workspace_invitations.sql`. Elle est déjà appliquée sur le projet Supabase.

- Table `tenant_invitations` : `id`, `tenant_id`, `email` (en minuscules), `invited_by`, `created_at` ; unique `(tenant_id, email)`. Pas de colonne de rôle : un invité est toujours `member`. Les owners et admins lisent, créent et suppriment les invitations (RLS).
- Fonctions appelées par le front : `my_invitations()`, `accept_invitation(p_invitation_id)`, `decline_invitation(p_invitation_id)`, `list_workspace_members(p_tenant_id)`, `remove_workspace_member(p_tenant_id, p_user_id)`.

## 5. Retour attendu

Les routes modifiées, les cas du §3 réellement exécutés avec leur résultat, et ce qui reste non testé.
