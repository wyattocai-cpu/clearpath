
Before I could even imagine what the product might look like, I began gathering all the relevant details to shape an internal tool for marketing compliance at a financial services company. 

Initial findings:
	- For each service that Clearpath offers, there are actually unique considerations that have to be applied to each, in addition to broader, ubiquitous rules and regulations
		- **Personal Loans and Credit Cards**
			- Subject to the [Truth in Lending Act](https://www.occ.gov/topics/consumers-and-communities/consumer-protection/truth-in-lending/index-truth-in-lending.html)
			- Triggering terms
			- Schumer box
			- Promo disclosures
		- **Mortgage Prequalification**
			- Varies state by state
			- **ASSUMPTION: I will assume California for this project**
		- **Ubiquitous**
			- UDAAP: the catch-all "unfair, deceptive, or abusive" standard
			- Text and call consent must be specific and documented
			- You must be able to opt out of emails
		- **Affiliates**
			- Must disclose they're paid
			- Clearpath is liable for claims affiliates make
			- Digital comparison shopping tools are also subject to these rules
	- Another contributor to the bottleneck is the innate conflict between throughput and auditability. Throughout the industry, the consensus records kept seem to be:
		- Final approved asset
		- disclosures
		- evidence of how it was reviewed/approved
		**- ASSUMPTION: These records are an educated assumption that I will be using throughout this project**

 **Who is involved in the approval process? Who are our users?**
- All educated assumptions

| Position                   | Role                                                                    |
| -------------------------- | ----------------------------------------------------------------------- |
| Submitter (from marketing) | drafts the asset, submits for review, often under deadline              |
| Affiliate Partner          | Owns the relationship between Clearpath and the affiliate creative team |
| Reviewer                   | Does an initial review of asset                                         |
| Legal Counsel              | Escalation point for novel cases                                        |
| Principal reviewer         | Final sign off                                                          |
| Brand/Design rep           | Approves the asset from a branding perspective                          |
**What does the approval process look like? What's the order of operations?**
- All educated assumptions
1. Asset media submission
2. Triage - how much scrutiny does this change require?
3. Checklist review by reviewer
4. Revisions loop (if necessary)
5. Escalation (if necessary)
6. Final sign off
7. Lock asset, audit info saved
8. Publication

**Specific pain points I'm seeing**
- No versioning for assets
- limited visibility: what assets are stuck? what needs a review? 
- All changes are treated equally (new asset vs small change)
- Manual audit trail (potential for human error)
- Difficult promo tracking
	- Something should alert you when a promo expires and that marketing material needs to be pulled
- No permissions
	- With so many different users playing different roles, permissions should prevent users from performing actions outside the scope of their work (like publishing an unapproved asset)
- Initial reviewers are probably stuck making the same surface-level revisions over and over, this can be avoided
- Based on the type of submitted asset, the system should know what needs to be checked
- You should be able to see the asset right next to the revisions, checklist, comments, etc.
- You should be able to publish with the click of a button
	- Kind of out of scope for this demo

[This was a super valuable resource for this section.](https://www.sedric.ai/blog/marketing-review) Given that the general approval flow outlined above is standard for most industries and already exists in users' mental models, my solution should roughly follow those steps. Given the strict regulation in this industry, it's a challenge to know where to keep the human in the loop and where to automate. I'll have to separate all the rote tasks that I can, and leave the subjective and legally significant work to the humans. 