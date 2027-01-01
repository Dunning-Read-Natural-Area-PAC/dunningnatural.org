const MAX_CAPTION_LENGTH = 150;

// Captions can run to hundreds of characters and end in a pile of hashtags,
// which is a lot to listen to for each link. The full text is on Instagram.
function shortCaption(caption) {
    const text = (caption || '')
        .replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (text.length <= MAX_CAPTION_LENGTH)
        return text;

    return text.slice(0, MAX_CAPTION_LENGTH).replace(/\s+\S*$/, '') + '…';
}

function postDescription(post, label) {
    // Safari can't parse the "+0000" offset that Instagram returns
    const date = new Date(post.timestamp.replace(/\+0000$/, 'Z'))
        .toLocaleDateString(document.documentElement.lang, { dateStyle: 'long', timeZone: 'America/Chicago' });
    const caption = shortCaption(post.caption);

    return `${label}, ${date}` + (caption ? `: ${caption}` : '');
}

// Function to fetch and display Instagram feed
function getInstagramFeed() {
    const feedSection = document.getElementById('ig-feed-section');

    fetch(`/recent-instagram-posts`)
        .then(response => {
            if (response.ok) {
                return response.json();
            }
            return Promise.reject(response);
        })
        .then(data => data.posts)
        .then(data => {
            const feedContainer = document.getElementById('ig-feed');

            var documentFragment = document.createDocumentFragment();

            data.forEach(post => {
                // TODO
                if (post.media_type == 'VIDEO')
                    return

                const postItem = document.createElement('li');
                // "relative" keeps the visually hidden text inside the scrolling area
                postItem.classList.add("relative", "basis-1/4", "flex-none", "m-2", "max-w-40");

                const postLink = document.createElement('a');
                postLink.href = post.permalink;
                postLink.target = '_blank';
                postLink.classList.add("block");

                // The caption names the link, and the image's alt text (if any was
                // set on Instagram) describes the photo. A caption rarely does that,
                // so it isn't used as alt text.
                const postText = document.createElement('span');
                postText.classList.add("sr-only");
                postText.textContent = postDescription(post, feedContainer.dataset.postLabel);

                const postImage = document.createElement('img');
                postImage.src = post.media_url;
                postImage.alt = post.alt_text || '';
                // Instagram only offers the full-size photo, so fetch each one as it's scrolled near.
                // An image is 0x0 until it loads, which would put them all in view and load them all,
                // so give it the 160px width it is shown at. The height is only a placeholder:
                // once loaded, the photo keeps its own shape.
                postImage.width = 160;
                postImage.height = 160;
                postImage.loading = 'lazy';
                postImage.decoding = 'async';

                postLink.append(postText, postImage);
                postItem.appendChild(postLink);
                documentFragment.appendChild(postItem);
            });

            feedContainer.appendChild(documentFragment)
        })
        .catch(error => {
            // Don't leave a heading with nothing under it
            feedSection.hidden = true;
            console.error('Could not load the Instagram feed', error);
        });
}

// Call the function to fetch and display the Instagram feed
getInstagramFeed();
