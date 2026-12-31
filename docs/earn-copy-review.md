# Earn copy for team1 review (#9, #23–25)

**Draft only. Do not publish these terms or enable result emails from this document.** The product direction below comes from Armin’s PR review. The final default terms and notices still need team1 approval.

## Default bounty terms (#9)

Proposed Markdown for the submission form:

> These terms apply when you submit work for a team1 bounty in the Ecosystem Hub. If the bounty lists additional terms, you accept those as well. To accept the terms shown on the form, check the acceptance box and submit your work.
>
> By submitting, you assign the rights in your submitted work to team1, whether or not your submission is selected for an award. Withdrawing removes your submission from review. It does not undo rights already granted to team1.
>
> If team1 selects your submission, any award is subject to team1’s eligibility, verification, sanctions and tax requirements. We send notices about bounty results to the email address on your Hub account.

Before approval, confirm the legal name of the entity receiving the assignment, the precise rights and scope (especially for open-source dependencies, prior work and jointly owned work), and how the default and additional terms interact if they conflict. The wording above summarizes the requested policy; it is not a substitute for the final terms.

## Above the submit button (#23)

> By submitting, you assign the rights in your submitted work to team1, whether or not your submission is selected for an award.

Show this only with the approved default terms. Display those terms and any additional terms in full before the acceptance checkbox. Keep recording acceptance per revision. The additional-terms version stays separate from the built-in terms version used to reject stale forms and recorded in the submission audit.

## Withdrawal dialog (#24)

> Withdrawing removes your submission from review. It does not undo any rights you already granted under the terms you accepted. You can still view the submission and its history.

This wording also fits older submissions without assuming they assigned rights to team1.

## Result email notices (#25)

Send to the email address on the contributor’s Hub account. For payouts that need a wallet, the verification channel is the winner’s submission page in the signed-in Hub. Earn staff request verification on the award before the owner can verify a wallet. Do not ask winners to send wallet details, private keys, recovery phrases, passwords or tax documents by email.

**Selected** · Subject: `team1 Earn: Your bounty submission was selected`

> Your submission was selected for an award. Sign in to the team1 Ecosystem Hub and open My submissions to view the result.
>
> Your award is subject to team1’s eligibility, verification, sanctions and tax requirements. If your award needs a payout wallet, open the award on your submission page and follow the instructions to verify your wallet address on Avalanche C-Chain. team1 will never ask for your private key or recovery phrase.

**Not selected** · Subject: `team1 Earn: Bounty results are available`

> The bounty results are available. Your submission was not selected for an award. Sign in to the team1 Ecosystem Hub and open My submissions to review the result. Thank you for contributing.

## Activation checklist

- Put the approved Markdown and submit notice in `approvedDefaultBountyTerms()` with a stable version. Verify a native bounty with no additional terms can be published and accepts new submissions and eligible revisions. Older acceptances are not rewritten.
- Register the approved templates in `EMAILS` and follow [the email confirmation flow](emails.md) before announcing results. Test both outcomes with a staging mail sink before enabling real delivery. Verify exactly one notice per eligible final-stage account and that a transport failure does not undo the announcement.
