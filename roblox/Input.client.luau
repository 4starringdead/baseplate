--!strict
-- Tells the server that this player is really here. It never says what they press.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UserInputService = game:GetService("UserInputService")

local remote = ReplicatedStorage:WaitForChild("BaseplateInput", 30) :: RemoteEvent?
if not remote then
	return
end

local last = -math.huge
local function here()
	local now = os.clock()
	if now - last >= 15 then
		last = now
		remote:FireServer()
	end
end

UserInputService.InputBegan:Connect(here)
UserInputService.InputChanged:Connect(function(input)
	-- A stick that is not quite centered moves on its own.
	if input.UserInputType.Name:find("Gamepad") and input.Position.Magnitude < 0.25 then
		return
	end
	here()
end)
