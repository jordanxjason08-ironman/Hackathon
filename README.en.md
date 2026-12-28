# Hackathon Calendar

[Find a hackathon](https://hackathon.51winwin.com/en) · [China](https://hackathon.51winwin.com/en/events/china) · [Online worldwide](https://hackathon.51winwin.com/en/events/online) · [中文说明](README.md)

[Registration tracking, autofill and optional phone, email or GitHub sign-in](docs/registration.md#english) · Your profile stays in this browser. Starring is optional.

Hackathon Calendar is a free bilingual directory of hackathons and innovation challenges. Browse without an account, compare dates, and follow the source link for rules and registration.

[![English discovery view with topic filters and event posters](public/share-en.jpg)](https://hackathon.51winwin.com/en)

## Planning a project

1. Start with [known registration deadlines](https://hackathon.51winwin.com/en/events/registration). A project deadline can fall weeks after registration closes. Check the exact time, time zone, eligibility and remaining places with the organizer.
2. Explore [AI](https://hackathon.51winwin.com/en/events/ai), [hardware](https://hackathon.51winwin.com/en/events/hardware), [student](https://hackathon.51winwin.com/en/events/students) or [Web3](https://hackathon.51winwin.com/en/events/web3) events. The home page defaults to university, adult and unspecified age groups. Use More filters for younger age groups.
3. Open a card, then choose Full event details for a shareable link. Switch languages to compare the original listing with the English overview. Event names and posters may be in the original language.
4. After registering with the organizer, return to the event and select **I’ve registered**. In **My events**, record a decision, change your next check-in or download a calendar reminder. Suggested dates are labeled separately from organizer announcements. Records stay in this browser and are lost if you clear site data.

## Public feeds

[Directory](https://hackathon.51winwin.com/en/events) · [RSS](https://hackathon.51winwin.com/en/feed.xml) · [JSON](https://hackathon.51winwin.com/en/events.json) · [Retrieval notes](https://hackathon.51winwin.com/en/llms.txt)

Use `deadlineType` to distinguish `registration`, `submission` and `unknown`. The `periodType` field distinguishes event dates from a submission window. Keep the original source URL with each citation. Schedules may change between updates.

## Run locally

Use Node.js 22 or 24 and Python 3 on macOS or Linux. Install with `npm ci`, fetch public events with `npm run refresh`, then run `npm run dev` and open [the English home page](http://localhost:3000/en). Runtime data and credentials are excluded from this repository.

Run `npm test`, `npm run typecheck` and `npm run build` before deploying. Set `HACKATHON_SITE_URL` to the public origin of your instance for canonical URLs, feeds and the sitemap.
