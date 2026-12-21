# Deployment Guide

Guess Your Spending is deployed on Vercel from the GitHub repository [ColbyJacks1/guess-your-spending](https://github.com/ColbyJacks1/guess-your-spending).

Live site: [https://guess-your-spending.vercel.app](https://guess-your-spending.vercel.app)

A push to `main` deploys to production. Run the tests and a local build before pushing (see "Updating Your Deployment").

The rest of this guide covers setting up a deployment from scratch, for example for your own copy of the app.

## Prerequisites

- Git installed on your computer
- A GitHub account
- A Vercel account (the free tier is enough)

## Step 1: Initialize Git Repository

If the project folder is not already a git repository, run this from the project folder:

```bash
git init
git add .
git commit -m "Initial commit: Guess Your Spending app"
```

## Step 2: Create GitHub Repository

1. Go to [GitHub](https://github.com) and log in
2. Click the "+" icon in the top right and select "New repository"
3. Name your repository (e.g., `guess-your-spending`)
4. Choose whether to make it public or private
5. **Do NOT** initialize with README, .gitignore, or license (the project already has these)
6. Click "Create repository"

## Step 3: Push to GitHub

Copy the commands from GitHub's "push an existing repository" section:

```bash
git remote add origin https://github.com/ColbyJacks1/guess-your-spending.git
git branch -M main
git push -u origin main
```

If you are deploying your own copy, use your own GitHub username in place of `ColbyJacks1`.

## Step 4: Deploy to Vercel

### Option A: Deploy via Vercel Dashboard (Easiest)

1. Go to [Vercel](https://vercel.com) and log in
2. Click "Add New" → "Project"
3. Import your GitHub repository (you may need to grant Vercel access to your GitHub account first)
4. Select the `guess-your-spending` repository
5. Vercel will detect that it is a Next.js project
6. Click "Deploy"
7. Wait for the deployment to complete (usually 1-2 minutes)
8. Your app is now live

### Option B: Deploy via Vercel CLI

Install the Vercel CLI:

```bash
npm i -g vercel
```

Deploy from the project folder:

```bash
vercel
```

Follow the prompts:
- Set up and deploy? **Y**
- Which scope? Choose your account
- Link to existing project? **N**
- What's your project's name? **guess-your-spending**
- In which directory is your code located? **./**
- Want to override the settings? **N**

When it finishes, the CLI prints the deployment URL.

## Step 5: Custom Domain (Optional)

To add a custom domain:

1. Go to your project in the Vercel dashboard
2. Click "Settings" → "Domains"
3. Add your custom domain
4. Follow Vercel's instructions to configure your DNS

## Environment Variables

This app doesn't need any environment variables. Transactions are read and processed in the browser.

## Analytics

The app includes Vercel Analytics (`@vercel/analytics`), which records anonymous page-view counts only. Transactions never leave the browser. Page views show up in the Vercel dashboard once Web Analytics is turned on for the project.

## Updating Your Deployment

Vercel rebuilds and redeploys the app whenever you push to the GitHub repository. A push to `main` goes to production, so check the change locally first:

```bash
npm test
npm run build
```

Then push:

```bash
git add .
git commit -m "Description of your changes"
git push
```

## Troubleshooting

### Build fails on Vercel
- Check the build logs in the Vercel dashboard
- Make sure all dependencies are listed in `package.json`
- Try building locally first: `npm run build`

### App doesn't load
- Check the browser console for errors
- Verify that the deployment completed successfully in Vercel

### CSV parsing issues
- Make sure the file is a CSV export of transactions (from YNAB, Monarch, Copilot, Empower, Rocket Money, a bank, or the example template)
- Check that the CSV has a date column, a description column (such as Payee, Merchant or Description) and an amount column (Amount, or Outflow/Debit). A Category column is optional and only needed for category mode
- The README section "Supported Data Formats" lists the accepted column names

## Support

If you run into a problem, please open an issue on the GitHub repository.
