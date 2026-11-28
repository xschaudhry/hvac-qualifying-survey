# LinkedIn post: project 02 (draft, owner posts)

Attach `docs/demo.mp4` (51 sec) as a native video. Best time from your notes: Tue to Thu, 7 to 9 am EST (5 to 7 pm Pakistan).

---

hvac ads bring in a lot of leads that can never turn into a job

renters asking for a new system (the landlord has to do that). homes 40 miles outside the area. people just browsing

and the office calls every single one of them

so i built a 9 question survey that sits between the ad and the phone (portfolio project 2 of 10)

tap to answer, about a minute on a phone
renter wants a new system? polite exit after question 3, nobody calls or texts them
zip outside the service area? polite exit after question 4
everyone else gets a score from 0 to 100. no heat today + owns the home + 15 year old system = top of the list

the good ones go straight to a booking page and get handed to the speed to lead system from project 1. in my test the text went out half a second after they hit submit

the owner gets a page showing exactly which question people quit on. turns out you learn a lot from that

built on the formbricks survey engine (open source, MIT) with pocketbase behind it. 34 automated tests passing. all demo data with a made up hvac company, not live with a real client yet

one thing i didnt expect: in code review i found that a fast double tap on the last button could hand the same lead off twice. small thing, but thats a double text to a real customer. fixed it

if you run a service business, what % of your ad leads are actually a fit? genuinely curious

#hvac #smallbusiness #automation

---

## Other openings (swap in for the first two lines)

**A.** most of the leads your hvac ads bring in will never be a job. heres how i filter them in under a minute

**B.** half a second. thats how long a qualified lead waited for a text in my test

## First comment (once the repo is public)

code + survey setup here if anyone wants to look: [link]
