# Connect Roblox

| What | Needs |
| --- | --- |
| You, the owner | The setup code from the log. It also works later, if you ever get locked out |
| Everyone else signing in | An Open Cloud key in Settings > Integrations: people paste a phrase in their profile. Or a Roblox OAuth app, see `.env.example`, limited to 10 people until Roblox reviews it. You can have both |
| Ranks and members | Nothing if your group shows its member list. New groups hide it: make it public in the group settings, or use an Open Cloud key with `group:read` |
| Change ranks from the dashboard | An Open Cloud API key with `group:write`, in Settings > Integrations. It can only give ranks that its creator can give |
| Minutes in game | The script from Settings > Your game, which comes with your address and group filled in. The dashboard has to be on the internet with https. People who do nothing for 5 minutes stop counting (you can change it) |

Ranks are updated from Roblox when someone signs in and every 30 minutes.

## Good to know

- Hiding a section takes it out of the menu. What each rank can read or do is decided in Settings > Permissions.
- Uploaded images have addresses that can't be guessed, but anyone with the address can open them.
- Nobody can give a permission they don't have. Only the owner gives full control, deletes the company or edits custom CSS.
- A permission set to "Never" for a person wins over their rank and teams. Whoever leaves the Roblox group loses everything.
- Birthdays keep only the day and the month. Discord names are typed by each person and not checked.
- The date someone joined the group is read from Roblox when there is an API key that can read the group (`group:read`). Without one, managers write it.
- Forms marked as anonymous don't save who answered.

---

[Back to the README](../README.md)
