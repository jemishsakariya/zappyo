# Zappyo admin guide

A short guide for the people who run the website day to day. You do not need to know how the website is
built. Each part says what to click and what you will see.

> **Status:** first version (P8-AD-09, 2026-12-17). The pictures are taken from the real panel by a script
> (`pnpm --filter @zappyo/admin guide:images`, see the end of this guide). Not yet checked by a person
> outside the team: that check is the open part of P8-AD-09.

The admin panel lives at its own address (ask the team for it). It works best on a computer. On a tablet
or a phone you can still check a submission, hide a broken game and read the dashboard.

## 1. Signing in

1. Open the admin panel. Type your **Email** and **Password**, then press **Sign in**.

   ![The sign-in screen](./guide-images/sign-in.png)

2. If you turned on two-factor (we ask everyone to), the panel then asks for a **six-digit code**. Open the
   authenticator app on your phone and type the code it shows for Zappyo. The panel signs you in as soon
   as you type the sixth digit.

   ![The two-factor step](./guide-images/two-factor.png)

3. You land on the **dashboard**: what is waiting for you, and shortcuts to the parts of the panel your role
   opens.

   ![The dashboard](./guide-images/dashboard.png)

**Your first sign-in.** You get an email with a link to set your password. The link works for 72 hours. After
you sign in, open **My account** (your name, top right) and choose **Turn on two-factor**: scan the code with
your authenticator app, type one code to confirm, and keep the ten **recovery codes** somewhere safe. A
recovery code signs you in once if you lose your phone.

**If something goes wrong.**

- "Email or password is incorrect." Check both and try again. After five wrong tries the account is locked
  for a while, and the message stays the same.
- "Too many attempts. Try again in N minutes." Wait that long, then try again.
- "Forgot your password?" on the sign-in screen sends a reset email.
- If you leave the panel open and do nothing for two hours, it signs you out. Two minutes before, it asks
  "Are you still there?": press **Stay signed in**. If you were signed out, a **Sign in again** box opens on
  top of the page, so whatever you were typing is kept.

## 2. Adding a game from a ZIP file

1. Open **Games** in the menu on the left. You see every game, with its status.

   ![The games list](./guide-images/games-list.png)

2. Press **New game**. Type the **Title** (the address under it fills itself in) and choose how the game
   reaches us, then press **Create game**. The game is a **Draft**: nobody outside the team can see it.

   ![A new game](./guide-images/new-game.png)

3. The game's editor opens, with tabs across the top. Open the **Builds** tab and press **Choose ZIP file**
   (or choose the game's folder). The panel shows the upload's progress; you can pause it and carry on later.
   A file larger than allowed is refused with the limit; if you may change the limits, a link takes you to
   **Settings → Game uploads**.

4. After the upload, the panel checks the files: **Uploaded**, **Queued**, **Security scan**, **Processing
   files**, then **Ready**. This takes a few minutes. You can leave the page; the check carries on.

   ![The Builds tab of a game](./guide-images/game-builds.png)

5. If a check fails, the panel says why in plain words (for example, no start file was found). Fix the ZIP
   and upload it again.

## 3. Previewing a game

When a version is **Ready**, press **Preview** on the Builds tab. The game opens in a private preview that
only signed-in admins can see. You can switch between desktop, tablet and phone sizes, reload the game and
see what the game reports in **Player events**. Play it for a minute: does it start, does it fit the screen,
do the controls work?

## 4. Publishing a game

1. Fill in the other tabs: **Basic** (descriptions, categories, rights), **Media** (icon, thumbnail,
   screenshots), **Game configuration**, **Content** (how to play, controls) and **SEO**.
2. Open the **Publication** tab. The **Publish checklist** shows what the game still needs. Each missing line
   links to the tab where you add it. **Publish** stays off until every required line says **Done**.

   ![The Publication tab](./guide-images/game-publication.png)

3. Press **Publish** and confirm. The game is on the website at once, and **View on site** appears at the top.
   You can also **Schedule** it for a date and time, or **Send for review** if someone else publishes.

## 5. Updating a game and going back to an older version

- **A new version.** On the **Builds** tab, upload the new ZIP. The live version keeps running while the new
  one is checked. When it is **Ready**, preview it. Then, in the version list under the upload, open its
  menu and choose **Activate**, then **Make live**. Players get the new version on their next load.
- **Going back.** If the new version has a problem, choose **Activate** on the older version in the same
  list. The panel calls this a **Roll back** and asks you to confirm. The newer version stays in the list.

## 6. Hiding a game in an emergency

There are two ways, both on the game's **Publication** tab.

- **Hide** takes the game off the website at once. Its status becomes **Hidden**. You can publish it again
  later.
- **Disable** is the emergency switch. The game stops loading for players at once, wherever it is shown, but
  its status does not change. The panel asks for a reason, which is saved in the audit log. Use **Enable** to
  turn it back on.

![The Disable dialog](./guide-images/game-disable.png)

When players report a broken game, the report is in **Inbox → Game reports**. You can hide the game from
the report too.

## 7. Turning all ads off

Open **Advertising**. The overview says whether ads are on and why.

![The advertising overview](./guide-images/ads-overview.png)

If ads cause a problem anywhere on the website, press **Turn all ads off**. Type the words `ADS OFF` and a
reason, then confirm. No ad shows anywhere from then on, and every admin sees an **Ads off** marker at the
top of the panel. **Turn ads back on** (with a reason) undoes it.

![Turning all ads off](./guide-images/ads-off.png)

## 8. Reviewing a submission

Developers send games with the form on the website. Open **Submissions**: the list opens on the ones that
**Need review**. Open one.

![A submission](./guide-images/submission-review.png)

1. Read the **Game** details and the developer's text, and look at **Files and scan results**. Only files the
   scan found clean can be downloaded.
2. Open the **Private preview** and play the game.
3. Decide in the **Decision** box:
   - **Approve** (a message is optional),
   - **Request changes** (say what to change),
   - **Reject** (give the reason).

   Each one shows the email the developer will get before you send it.
4. After **Approve**, press **Convert to draft game**. A draft game is made from the submission, with its
   files. Then follow parts 3 and 4 of this guide to check and publish it.

## 9. Editing a page of the website

Open **Pages** and choose a page (or **New page**). Change the title and the text: the editor has headings,
lists, links, images and tables.

![The page editor](./guide-images/page-editor.png)

- **Save draft** keeps your changes without showing them on the website.
- **Preview** opens the page as it will look, in a new tab.
- **Publish** shows it on the website. On a published page, **Save** updates it at once.
- **Revisions** lists every saved version. You can compare one with the current page, or **Restore** it.
- **Move to bin** takes the page off the website. Press **Undo** in the message to bring it back, or
  open **Bin** on the Pages list later and choose **Restore**. A restored page comes back as a draft, so
  publish it again. Blog posts have the same bin.

## 10. Who to ask for access

Each admin has one or more **roles**, and a role decides what you can see and do. If you open a screen your
role does not include, the panel says so:

![No access](./guide-images/no-access.png)

Ask a **Super Admin** of your team. Super Admins invite new admins, give roles and can reset another
admin's two-factor if they lose their phone. If your role changes while you work, the next thing you try
that it no longer allows says "You are no longer allowed to do this.", and the menu and buttons change to
match. Everything admins change is written in the **Audit log**.

---

**For the team: updating the pictures.** The pictures come from
[`apps/admin/tests/admin-guide.guide.ts`](../../apps/admin/tests/admin-guide.guide.ts), run with
`pnpm --filter @zappyo/admin guide:images` (the "Admin guide" Playwright project; it never runs with the
test suite). It needs the demo catalogue (`pnpm db:seed:demo`), makes its own admin, submission and page,
and removes the submission and the page afterwards. Run it after a change to a screen shown here, look at
the new pictures, and commit them with the change.
