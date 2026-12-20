const BASIC_FIELDS = "id,caption,media_type,media_url,permalink,timestamp"
// On an album, alt text is set on each photo rather than on the post
const FIELDS_WITH_ALT_TEXT = BASIC_FIELDS + ",alt_text,children{alt_text}"

function fetchMedia(accessToken, fields) {
    return fetch(`https://graph.instagram.com/v22.0/me/media?fields=${encodeURIComponent(fields)}&access_token=${accessToken}`)
}

async function getInstagramFeed(accessToken) {
    var response = await fetchMedia(accessToken, FIELDS_WITH_ALT_TEXT)

    if (!response.ok) {
        // Alt text is worth having, but not worth losing the whole feed over
        console.warn("Request including alt text failed, retrying without it. Response code " + response.status + ". Body: " + await response.text())
        response = await fetchMedia(accessToken, BASIC_FIELDS)
    }

    var body = await response.text()

    if (!response.ok) {
        throw ("Issue fetching from Instagram. Response code " + response.status + ". Body: " + JSON.stringify(body))
    }

    return JSON.parse(body).data.slice(0, 15).map(withAltText)
}

// The feed shows an album's first photo, so use that photo's alt text
function withAltText({ children, ...post }) {
    return { ...post, alt_text: post.alt_text || children?.data?.[0]?.alt_text }
}

function cache_headers() {
    const result = new Headers();
    result.append("Cache-Control", "public, immutable, max-age=3600");
    return result
}

export async function onRequest(context) {
    const token = await context.env.DRNA_IG_Feed.get("INSTAGRAM_TOKEN");

    if (!token) {
        console.warn("Token could not be read from environment. Call to get content will fail.")
    }

    var posts = await getInstagramFeed(token)

    var response_options = {
        headers: cache_headers()
    }

    return new Response(JSON.stringify({ posts }), response_options)
}
