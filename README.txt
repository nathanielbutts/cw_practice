CW Trainer countdown update

Apply one patch from this ZIP with git am.

cw-practice-from-phase-3.patch
  Use if your clone has Phase 3 and no Practice tab. This brings it to
  Phase 4 and includes Continuous practice and the updated countdown.
  Verified against the GitHub main branch at bc3c501.

cw-practice-countdown-update.patch
  Use if your clone has Continuous in every Practice mode and has not
  applied the first countdown patch.

cw-practice-countdown-visibility.patch
  Use if your clone already has the first countdown patch. This adds the
  timer beside the Start controls.

After applying the patch to the Pages source branch, push that branch
to GitHub and wait for its Pages deployment to finish.
