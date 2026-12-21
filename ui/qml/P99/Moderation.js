.pragma library

var REASONS = [{ id: "spam", name: "Spam" }, { id: "abuse", name: "Abuse or harassment" }, { id: "other", name: "Something else" }]

var REPORT = "Report…"
var REPORT_TITLE = "Report"
var REPORT_NOTE = "Anything the Owners should know (optional)"
var REPORT_SEND = "Send report"
var REPORT_OFFLINE = "Reporting needs a connection."

var COMMENT_ACTIONS = "Comment actions"
var DELETE_COMMENT = "Delete comment"
var DELETE_COMMENT_ASK = "Delete this comment? It goes for everyone, with its reactions and files. Replies to it stay."

var BLOCK_BODY = "You won't see their cards and comments, and their mentions and replies won't notify you. They aren't told. You can unblock them in Settings › Account › Blocked people."
var BLOCK_OFFLINE = "Blocking needs a connection."
var BLOCKED_LINE = "Comment from a person you blocked"
var BLOCKED_PEOPLE = "Blocked people"
var BLOCKED_NONE = "You haven't blocked anyone. Block a person from their name on a comment or in People."
var UNBLOCK = "Unblock"

var PROFILE_ROW = "Delete my profile…"
var PROFILE_TITLE = "Delete my profile"
var PROFILE_SAMPLE = "This is sample data: nothing is deleted. In your own account this deletes your profile as described."
var PROFILE_BODY = "This deletes your shared P99 profile: your name, username, picture, sort order and space colours, the list of your spaces, and your sign-ins. Each space drops its copy of your picture. This device signs out, stops its notifications and leaves the spaces it joined."
var PROFILE_STAYS = "What stays: the cards, comments, reactions and files you wrote stay in each space, under its Owners' control, with your invite code until an Owner revokes it."
var PROFILE_NONE = "You're not signed in by e-mail, so this device has no shared profile to delete. Your name and picture in a space you joined by its code stay with that space; sign in with your e-mail to delete your shared profile."
var PROFILE_OFFLINE = "Deleting your profile needs a connection."

var REPORTS = "Reports"
var CARD_ITSELF = "The card itself"
var DISMISS = "Dismiss"
var OPEN_CARD = "Open card"

function reasonName(id) {
    for (var i = 0; i < REASONS.length; ++i)
        if (REASONS[i].id === id)
            return REASONS[i].name
    return id
}

function firstName(name, username) {
    var first = String(name || "").trim().split(/\s+/)[0]
    return first.length ? first : String(username || "")
}

function blockLabel(name, username) {
    return "Block " + firstName(name, username) + "…"
}

function unblockLabel(name, username) {
    return UNBLOCK + " " + firstName(name, username)
}

function blockTitle(name) {
    return "Block " + name + "?"
}

function typeToDelete(word) {
    return "Type " + word + " to delete it for good."
}

function noReports(space) {
    return "No open reports. When someone reports a card or a comment in " + space + ", it shows here."
}

function reportsButton(open) {
    return open > 0 ? REPORTS + " · " + open : REPORTS
}

function flaggedBy(name, ago) {
    return "Flagged by " + name + (ago.length ? " · " + ago : "")
}

function wroteIt(name) {
    return "Written by " + name
}
