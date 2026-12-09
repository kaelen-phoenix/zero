# Records the demo shown at the top of the README: vhs docs/demo/zero.tape
# Needs charmbracelet/vhs and a factory with a line whose project is a small sample with tests and a GitHub remote.
Output docs/demo/zero.gif

Set Shell "bash"
Set FontSize 16
Set Width 1200
Set Height 640
Set TypingSpeed 60ms

Type "zero request 'show a greeting by name in the sample project'"
Sleep 1s
Enter
Sleep 4s

Type "clear"
Enter
Type "zero status"
Sleep 1s
Enter
Sleep 8s

Type "zero status"
Sleep 1s
Enter
Sleep 8s

Type "clear"
Enter
Type "zero status"
Sleep 1s
Enter
Sleep 4s

# The merged pull request
Type "gh pr list --state merged --limit 1"
Sleep 1s
Enter
Sleep 6s
