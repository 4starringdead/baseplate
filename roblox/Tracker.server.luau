--!strict
-- Baseplate activity tracker: tells your dashboard who from your group is playing, about once a minute.
--
-- The easy way: Settings > Your game > Download, and drop the file in Studio. Everything below comes filled in.
-- By hand: put this Script in ServerScriptService, put Input.client.luau inside it with the name "Input"
-- (a Script with RunContext Client, disabled), and fill in the next two lines.
local ADDRESS = "https://YOUR-DASHBOARD/api/ingest/YOUR-COMPANY"
local GROUP_ID = 0 -- Players outside of this group are never sent.

-- The key is not here on purpose: anyone who can open your game in Studio could read it.
-- Save it as a secret called "BaseplateKey" in the Creator Dashboard (your game > Secrets).

local HttpService = game:GetService("HttpService")
local MarketplaceService = game:GetService("MarketplaceService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local EVERY = 60 -- Seconds between messages.
local QUIET = 300 -- With nobody from the group inside, one message now and then so you can see it is connected.
local STUDIO = RunService:IsStudio()

type Watch = { joined: number, active: number, sent: number, reports: boolean, place: Vector3?, look: Vector3? }
type Entry = { id: number, idle: number, ago: number, here: number }

local watching: { [Player]: Watch } = {}
local left: { { id: number, active: number, at: number, from: number } } = {}

local found, key = pcall(function()
	return HttpService:GetSecret("BaseplateKey")
end)
if not found then
	if STUDIO then
		warn("[Baseplate] To test in Studio, add the secret BaseplateKey in File > Experience Settings > Security > Local Secrets.")
	else
		warn("[Baseplate] The secret BaseplateKey is missing. Activity will not be saved.")
	end
	return
end
local authorization = (key :: any):AddPrefix("Bearer ")

-- ---------- Who is here, and who is only connected ----------
-- The small client script says when someone uses the keyboard, the mouse, a gamepad or the screen.
local remote = Instance.new("RemoteEvent")
remote.Name = "BaseplateInput"
remote.Parent = ReplicatedStorage
remote.OnServerEvent:Connect(function(player)
	local w = watching[player]
	if w then
		w.active = os.clock()
		w.reports = true
	end
end)
local input = script:FindFirstChild("Input")
if input and input:IsA("BaseScript") then
	input.Name = "BaseplateInputClient"
	input.Parent = ReplicatedStorage
	input.Enabled = true
end

local function watch(player: Player)
	for _ = 1, 5 do
		local ok, inside = pcall(player.IsInGroupAsync, player, GROUP_ID)
		if ok then
			if inside and player.Parent and not watching[player] then
				local now = os.clock()
				watching[player] = { joined = now, active = now, sent = now, reports = false }
				player.Chatted:Connect(function()
					local w = watching[player]
					if w then
						w.active = os.clock()
					end
				end)
			end
			return
		end
		task.wait(5) -- Roblox did not answer.
	end
end

-- Until a player's client script says something, walking and turning count instead. Someone seated is measured from the seat, or every passenger of a plane would look active.
local function moved(player: Player, w: Watch): boolean
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if not root or not humanoid then
		return false
	end
	local seat = humanoid.SeatPart
	local at = if seat then seat.CFrame:ToObjectSpace(root.CFrame) else root.CFrame
	local before, facing = w.place, w.look
	w.place, w.look = at.Position, at.LookVector
	if seat and seat:IsA("VehicleSeat") and (seat.ThrottleFloat ~= 0 or seat.SteerFloat ~= 0) then
		return true
	end
	return before ~= nil and facing ~= nil and ((at.Position - before).Magnitude > 1 or (at.LookVector - facing).Magnitude > 0.2)
end

-- ---------- Messages ----------
local name = game.Name
pcall(function()
	name = MarketplaceService:GetProductInfoAsync(game.PlaceId).Name
end)

local function send(players: { Entry }): boolean
	local ok, response = pcall(function()
		return HttpService:RequestAsync({
			Url = ADDRESS,
			Method = "POST",
			Headers = { ["Content-Type"] = "application/json", ["Authorization"] = authorization },
			Body = HttpService:JSONEncode({ job = if game.JobId ~= "" then game.JobId else "studio", place = tostring(game.PlaceId), name = name, studio = STUDIO, players = players }),
		})
	end)
	if not ok then
		warn("[Baseplate] Could not reach the dashboard: " .. tostring(response))
		return false
	elseif not response.Success then
		warn(`[Baseplate] The dashboard answered {response.StatusCode}: {response.Body}`)
		return false
	end
	return true
end

local function round(closing: boolean?): boolean
	local now = os.clock()
	local list: { Entry } = {}
	for _, x in left do
		table.insert(list, { id = x.id, idle = math.floor(x.at - x.active), ago = math.floor(now - x.at), here = math.ceil(x.at - x.from) })
	end
	local gone = #left
	for player, w in watching do
		table.insert(list, { id = player.UserId, idle = math.floor(now - w.active), ago = 0, here = math.ceil(now - w.sent) })
	end
	if #list == 0 and closing then
		return true
	end
	if not send(list) then
		return false -- What was not delivered goes in the next message.
	end
	for _, w in watching do
		w.sent = math.max(w.sent, now)
	end
	for _ = 1, gone do
		table.remove(left, 1)
	end
	return true
end

Players.PlayerAdded:Connect(watch)
Players.PlayerRemoving:Connect(function(player)
	local w = watching[player]
	if w then
		watching[player] = nil
		table.insert(left, { id = player.UserId, active = w.active, at = os.clock(), from = w.sent })
	end
end)
for _, player in Players:GetPlayers() do
	task.spawn(watch, player)
end

if STUDIO then
	-- Testing never counts as activity. It only checks that the address and the key are right.
	if send({}) then
		print("[Baseplate] Connected. In the real game, activity will be saved.")
	end
	return
end

game:BindToClose(function()
	round(true)
end)
local last = -QUIET
while true do
	local now = os.clock()
	for player, w in watching do
		if not w.reports and moved(player, w) then
			w.active = now
		end
	end
	local busy = #left > 0 or next(watching) ~= nil
	if now - last >= (if busy then EVERY else QUIET) then
		last = now
		round()
	end
	task.wait(5)
end
