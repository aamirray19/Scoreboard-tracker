# Put CPL online with Vercel

Open **Windows PowerShell**. Run the steps below in order in the same window.

## 1. Open the CPL folder

```powershell
Set-Location 'C:\Users\rayyanmo\Downloads\FP_PT\touchline'
npm.cmd ci
```

## 2. Set up your Vercel project

```powershell
npx.cmd vercel link
```

If asked, sign in to Vercel in your browser. Choose your account and create a project named **cpl**, or select your CPL project if you already made one. Keep the current folder as the project directory. If asked to pull environment variables, choose **No** so your local admin settings stay available for step 4. [Vercel project setup](https://vercel.com/docs/cli/link)

## 3. Add the online database

This database stores CPL's tournaments, fixtures, and results after the app goes live. Run the command and follow the prompts to choose a Neon plan. [Neon on Vercel](https://vercel.com/integrations/neon)

```powershell
npx.cmd vercel integration add neon --name cpl-db -e production --no-env-pull
```

## 4. Set up your CPL admin login online

Copy and run this whole block. It reads the admin settings already on your computer so you can use the same CPL login online. [Vercel environment variables](https://vercel.com/docs/cli/env)

```powershell
$cplAdmin = ConvertFrom-StringData (Get-Content -Raw -LiteralPath '.env.local')
$cplAdmin.CPL_ADMIN_USERNAME | npx.cmd vercel env add CPL_ADMIN_USERNAME --environment production --type config --yes
$cplAdmin.CPL_ADMIN_PASSWORD_HASH | npx.cmd vercel env add CPL_ADMIN_PASSWORD_HASH --environment production --type secret --yes
Remove-Variable cplAdmin
```

## 5. Copy your tournaments to the online database

```powershell
npx.cmd vercel env run -e production -- node scripts/seed-vercel.mjs
```

On your first run, look for **Seeded 2 tournaments**. If the command fails, use the database fix below and finish this step before publishing.

## 6. Publish and check the link

```powershell
npx.cmd vercel deploy --prod
```

Open the production website link in a private browser window. Switch between **Football Open** and **Football 8–13**, check that the fixtures appear, and try **Admin sign in** with your CPL credentials. Share the production website link with viewers. [Vercel deployment guide](https://vercel.com/docs/projects/deploy-from-cli)

## If step 5 can't connect to the database

Open your **cpl-db** database in Neon and use **Connect** to copy its connection string. In PowerShell, run the block below, then return to step 6 once the import succeeds.

```powershell
$env:DATABASE_URL = (Get-Clipboard).Trim()
node scripts/seed-vercel.mjs
Remove-Item Env:DATABASE_URL
```
