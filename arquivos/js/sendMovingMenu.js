import {
    generateWAMessageFromContent,
    prepareWAMessageMedia
} from '@whiskeysockets/baileys';

export async function sendMovingMenu({
    conn,
    to,
    image,
    caption,
    contextInfo = {},
    quoted,
    videoEnabled = true,
    videoUrl = ''
}) {
    if (!videoEnabled || !videoUrl) {
        await conn.sendMessage(to, { image, caption, contextInfo }, quoted ? { quoted } : {});
        return;
    }

    const upload = conn.waUploadToServer;
    const preparedImage = await prepareWAMessageMedia({ image }, { upload });
    const preparedVideo = await prepareWAMessageMedia(
        { video: { url: videoUrl } },
        { upload }
    );

    const imageMessage = generateWAMessageFromContent(
        to,
        {
            imageMessage: {
                ...preparedImage.imageMessage,
                caption,
                contextInfo: {
                    ...contextInfo,
                    pairedMediaType: 5,
                    statusSourceType: 0
                }
            }
        },
        quoted ? { quoted } : {}
    );

    await conn.relayMessage(to, imageMessage.message, { messageId: imageMessage.key.id });

    await conn.relayMessage(
        to,
        {
            videoMessage: {
                ...preparedVideo.videoMessage,
                caption: '',
                contextInfo: {
                    ...contextInfo,
                    pairedMediaType: 6,
                    statusSourceType: 0
                }
            },
            messageContextInfo: {
                messageAssociation: {
                    associationType: 12,
                    parentMessageKey: imageMessage.key
                }
            }
        },
        {}
    );
}
