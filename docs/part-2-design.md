# Part 2: Design

My research gave me a good window into the specific blockers and priorities of this system's stakeholders. Next, I'm thinking about the product's design- from both a UI perspective and a system perspective.

<br>

**Stack**
This is a pretty boilerplate webapp structure. We'll need some sort of frontend framework, most likely React and Node.js, I like to use Supabase as a DB, Vercel for deployments. I may change this later, I also will hopefully have time to add some AI integrations.

<br>

**Pages**
- **Primary Pages**
	- Login
	- Dashboard/Queue
		- Jira style?
		- Highly sortable and customizable
	- New Submission
	- Review Workspace
		- House asset, history, checklist, comments, etc
		- Adapts based on review status
	- Asset Library
		- Library of all system assets
		- Searchable, filterable, can produce audit trails
- **Secondary pages**
	- Audit trail
	- Permissions config

<br>

**Permission Matrix**
<br>
<br>
Roles: **SUB** Submitter (marketing) · **AFF** Affiliate partner · **REV** Reviewer · **LEG** Legal counsel · **PRN** Principal reviewer · **BRD** Brand/design rep · **ADM** Admin (compliance ops; **ASSUMPTION**: someone has to manage the Permissions page)
<br>

✅ allowed · 🔸 own / assigned only
<br>
| Permission | key | SUB | AFF | REV | LEG | PRN | BRD | ADM |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| View queue & assets | `asset.view` | 🔸 | 🔸 | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create submission / new version | `asset.submit` | ✅ | 🔸 | — | — | — | — | — |
| Withdraw submission | `asset.withdraw` | 🔸 | 🔸 | — | — | — | — | ✅ |
| Triage (set risk tier, assign) | `review.triage` | — | — | ✅ | — | ✅ | — | ✅ |
| Complete checklist items | `checklist.complete` | — | — | 🔸 | 🔸 | 🔸 | — | — |
| Comment | `comment.create` | 🔸 | 🔸 | ✅ | ✅ | ✅ | ✅ | — |
| Request changes | `review.request_changes` | — | — | 🔸 | 🔸 | 🔸 | 🔸 | — |
| Escalate to legal | `review.escalate` | — | — | 🔸 | — | 🔸 | — | — |
| Resolve escalation | `review.resolve_escalation` | — | — | — | 🔸 | — | — | — |
| Brand approval | `review.approve_brand` | — | — | — | — | — | 🔸 | — |
| Final sign-off (locks asset) | `review.approve_final` | — | — | — | — | 🔸 | — | — |
| Publish approved asset | `asset.publish` | 🔸 | — | — | — | — | — | ✅ |
| Pull / expire published asset | `asset.pull` | 🔸 | — | — | ✅ | ✅ | — | ✅ |
| View & export audit trail | `audit.export` | — | — | ✅ | ✅ | ✅ | — | ✅ |
| Edit checklist templates | `template.edit` | — | — | — | ✅ | ✅ | — | ✅ |
| Manage users & permissions | `admin.permissions` | — | — | — | — | — | — | ✅ |

<br>

**Wireframes**
Normally, I would use Figma and create my wireframes from scratch. Given the time constraints of this project, I'm using my own custom Vite plugin + Claude skill that allows for rapid agentic design iteration while still letting me control all the little details I care about. My wireframing process starts from a pure layout perspective, focusing simply on how we fit all necessary info on the page. Here are a few iterations I made for the Review Workspace layout:

<img src="../docs/assets/iteration1.png" alt="Iteration1" width="30%" />
<img src="../docs/assets/iteration2.png" alt="Iteration2" width="30%" />
<img src="../docs/assets/iteration3.png" alt="Iteration3" width="30%" />

<br>
From these rough layouts, I chose my favorites and added type, styling, etc. Still very rough.
<br>


<img src="../docs/assets/wireframe1.png" alt="wireframe1" width="40%" />
<img src="../docs/assets/wireframe2.png" alt="wireframe2" width="40%" />
<img src="../docs/assets/wireframe3.png" alt="wireframe3" width="40%" />
<img src="../docs/assets/wireframe4.png" alt="wireframe4" width="40%" />