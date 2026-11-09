# 🩸 BloodCare Portal

![MongoDB](https://img.shields.io/badge/MongoDB-4EA94B?style=for-the-badge&logo=mongodb&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Redux](https://img.shields.io/badge/Redux-593D88?style=for-the-badge&logo=redux&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-326CE5?style=for-the-badge&logo=kubernetes&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-7B42BC?style=for-the-badge&logo=terraform&logoColor=white)

A full-stack **MERN** blood bank management system with **4 role-based dashboards** — Donor, Organisation, Hospital, and Admin — containerized with Docker, deployable to Kubernetes, and provisioned on AWS with Terraform.

---

## ✨ Features

- 🔐 **JWT Authentication** with role-based access control (custom Express middleware)
- � **Email verification** on registration + **password reset** via secure crypto tokens (Nodemailer)
- �👥 **4 Roles** — Donor, Organisation, Hospital, Admin — from a single User model with conditional fields
- 🩸 **Ledger-style inventory** — available stock is **computed** (sum of in − out via MongoDB aggregation), never stored as a mutable field → full audit trail, no data drift
- ⏳ **90-day donation cooldown** enforced for donors; blood-group match validation
- 🤝 **Donor-to-donor requests** with **backend-enforced privacy** — contact details revealed only after explicit acceptance
- ✅ **Request workflow** — create, approve/reject, automatic inventory update, **idempotency check** to prevent duplicate processing
- � **Reports** (blood in / blood out, grouped) with **CSV export** (client-side, handles commas/quotes safely)
- ⚡ **3-layer validation** — Yup (frontend), Zod (backend), Mongoose (database)
- 🚀 **Redis caching** for availability (with graceful degradation if Redis is down)
- �️ **Security** — Helmet, rate limiting, CORS
- 📱 **Responsive UI** — Tailwind CSS, Redux Toolkit, Formik

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Redux Toolkit, Formik + Yup, Axios |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Auth | JWT, bcryptjs |
| Validation | Yup (FE), Zod (BE), Mongoose (DB) |
| Email | Nodemailer |
| Caching | Redis |
| Security | Helmet, express-rate-limit, CORS |
| DevOps | Docker, docker-compose, Kubernetes, GitHub Actions (CI), Terraform |
| Deployment | Render (backend), Vercel (frontend), MongoDB Atlas |

---

## 🚀 Getting Started (Local)

### Prerequisites
- Node.js v18+
- MongoDB (local or Atlas)

### Installation

**1. Clone the repo**
```bash
git clone https://github.com/Srushti-Mudholkar/BloodCarePortal.git
cd BloodCarePortal/BloodCare
```

**2. Install backend dependencies**
```bash
npm install
```

**3. Install frontend dependencies**
```bash
cd client && npm install
```

**4. Create `.env` in `BloodCare/`** (see `.env.example`)
```env
PORT=8080
DEV_MODE=development
MONGO_URL=mongodb://127.0.0.1:27017/bloodcare
JWT_SECRET=your_secret_key_here
# optional
REDIS_URL=redis://localhost:6379
```

**5. Run the app**
```bash
# both frontend + backend together
npm run dev
```
Open → **http://localhost:5173**

---

## � Run with Docker

The whole stack (backend, frontend + Nginx, MongoDB, Redis) runs with one command:

```bash
docker-compose up -d --build
```
- Backend → http://localhost:8080
- Frontend → http://localhost:5173

Tear down (keeps data volume):
```bash
docker-compose down
```

> The frontend uses a **multi-stage** Dockerfile (build with Node → serve static files via Nginx), keeping the final image small. The backend is a single-stage Node image. Services reach each other by **service name** on Compose's internal network (e.g. `mongodb://mongodb:27017`).

---

## ☸️ Kubernetes

Deploy to a cluster (e.g. minikube):
```bash
kubectl apply -f my-k8s.yaml
kubectl get pods
kubectl get deployment
```
Runs **2 replicas** with self-healing (Deployment maintains desired count) behind a **NodePort Service**, with environment variables injected from a Kubernetes **Secret** (`secretRef`).

---

## 🏗️ Infrastructure as Code (Terraform)

The `terraform/` folder provisions AWS infrastructure as code:
```bash
cd terraform
terraform init      # download the AWS provider
terraform plan      # preview what will be created
terraform apply     # create the resources (EC2 + security group)
terraform destroy   # tear everything down
```
Provisions an **EC2 instance** + a **security group** (ports 22/80/8080). Credentials are supplied via `aws configure` and never committed.

---

## 🔄 CI (GitHub Actions)

On every push / PR to `main`, the pipeline verifies the build:
- **Backend** — `node --check server.js` (syntax check)
- **Frontend** — `npm run build` (compile check)

CD is handled by Render/Vercel auto-deploy from the repo.

---

## 📁 Project Structure

```
BloodCare/
├── config/            # MongoDB connection
├── controllers/       # auth, inventory, request, donorRequest, admin, user
├── middlewares/       # JWT auth + validation
├── models/            # userModel, inventoryModel, requestModel, donorRequestModel
├── routes/            # auth, inventory, request, donor-request, admin, user
├── validators/        # Zod schemas
├── utils/             # redis, emailService, exportCSV, etc.
├── Dockerfile         # backend (single-stage)
├── docker-compose.yml # backend + frontend + mongodb + redis
├── my-k8s.yaml        # Kubernetes Deployment + Service
├── terraform/         # Infrastructure as Code (AWS)
├── server.js          # Express entry point
└── client/            # React frontend
    └── src/
        ├── components/  # Layout, DataTable, StatCard
        ├── pages/       # auth, donor, organisation, hospital, admin
        ├── redux/       # store, authSlice
        └── utils/       # axios instance (JWT interceptor)
```

---

## 🔑 Key API Endpoints

### Auth (`/api/v1/auth`)
| Method | Endpoint | Description |
|---|---|---|
| POST | `/register` | Register (sends verification email) |
| POST | `/login` | Login (returns JWT) |
| GET | `/current-user` | Get logged-in user |
| GET | `/verify-email/:token` | Verify email |

### Inventory (`/api/v1/inventory`)
| Method | Endpoint | Description |
|---|---|---|
| POST | `/create` | Add blood record (in/out) |
| GET | `/get` | Org inventory |
| GET | `/availability` | Blood group availability (cached) |
| GET | `/donor-history` | Donor's donation history |
| GET | `/hospital-history` | Hospital's request history |
| GET | `/report-in` `/report-out` | Grouped reports |

### Requests, Donor Requests, Admin, User
Role-protected routes for the blood request workflow, donor-to-donor requests, admin stats/management, and password reset.

---

## 👤 Author

**Srushti Mudholkar**
- GitHub: [@Srushti-Mudholkar](https://github.com/Srushti-Mudholkar)

---

## 📄 License

ISC
