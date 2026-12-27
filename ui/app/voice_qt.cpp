#include "voice.h"

#include <QtCore/QUrl>
#include <QtMultimedia/QAudioDevice>
#include <QtMultimedia/QAudioInput>
#include <QtMultimedia/QAudioOutput>
#include <QtMultimedia/QMediaCaptureSession>
#include <QtMultimedia/QMediaDevices>
#include <QtMultimedia/QMediaFormat>
#include <QtMultimedia/QMediaPlayer>
#include <QtMultimedia/QMediaRecorder>

namespace {
class QtVoice : public VoiceSide
{
public:
    explicit QtVoice(Voice* voice) : m_voice(voice) {}

    void ask(std::function<void(bool)> then) override { then(true); }

    bool record(const QString& file) override
    {
        const QAudioDevice device = QMediaDevices::defaultAudioInput();
        QMediaFormat format(QMediaFormat::Mpeg4Audio);
        format.setAudioCodec(QMediaFormat::AudioCodec::AAC);
        if (device.isNull() || !format.isSupported(QMediaFormat::Encode))
            return false;
        m_input = std::make_unique<QAudioInput>(device);
        m_session = std::make_unique<QMediaCaptureSession>();
        m_recorder = std::make_unique<QMediaRecorder>();
        m_session->setAudioInput(m_input.get());
        m_session->setRecorder(m_recorder.get());
        m_recorder->setMediaFormat(format);
        m_recorder->setEncodingMode(QMediaRecorder::ConstantBitRateEncoding);
        m_recorder->setAudioChannelCount(1);
        m_recorder->setAudioSampleRate(Voice::Rate);
        m_recorder->setAudioBitRate(Voice::Bits);
        m_recorder->setOutputLocation(QUrl::fromLocalFile(file));
        m_recorder->record();
        if (m_recorder->error() == QMediaRecorder::NoError)
            return true;
        drop();
        return false;
    }

    void finish(std::function<void(bool)> then) override
    {
        if (!m_recorder)
            return then(false);
        const auto done = [this, then] {
            const bool kept = m_recorder->error() == QMediaRecorder::NoError;
            m_recorder->disconnect();
            QMetaObject::invokeMethod(m_voice, [this, then, kept] {
                drop();
                then(kept);
            }, Qt::QueuedConnection);
        };
        if (m_recorder->recorderState() == QMediaRecorder::StoppedState)
            return done();
        QObject::connect(m_recorder.get(), &QMediaRecorder::recorderStateChanged, m_voice, [done](QMediaRecorder::RecorderState state) {
            if (state == QMediaRecorder::StoppedState)
                done();
        });
        m_recorder->stop();
    }

    bool play(const QString& file, const QString&, int from) override
    {
        if (!m_player) {
            m_output = std::make_unique<QAudioOutput>();
            m_player = std::make_unique<QMediaPlayer>();
            m_player->setAudioOutput(m_output.get());
            QObject::connect(m_player.get(), &QMediaPlayer::mediaStatusChanged, m_voice, [this](QMediaPlayer::MediaStatus status) {
                if (status == QMediaPlayer::LoadedMedia && m_from > 0) {
                    m_player->setPosition(m_from);
                    m_from = 0;
                } else if (status == QMediaPlayer::EndOfMedia) {
                    m_voice->over();
                }
            });
            QObject::connect(m_player.get(), &QMediaPlayer::errorOccurred, m_voice, [this] { m_voice->broken(); }, Qt::QueuedConnection);
        }
        const QUrl url = QUrl::fromLocalFile(file);
        if (m_player->source() == url) {
            m_player->setPosition(from);
        } else {
            m_from = from;
            m_player->setSource(url);
        }
        m_player->play();
        return true;
    }

    void pause() override
    {
        if (m_player && m_player->playbackState() == QMediaPlayer::PlayingState)
            m_player->pause();
    }

    int at() override { return m_player && m_from == 0 ? int(m_player->position()) : -1; }

private:
    void drop()
    {
        m_session.reset();
        m_recorder.reset();
        m_input.reset();
    }

    Voice* m_voice;
    int m_from = 0;
    std::unique_ptr<QAudioInput> m_input;
    std::unique_ptr<QMediaRecorder> m_recorder;
    std::unique_ptr<QMediaCaptureSession> m_session;
    std::unique_ptr<QAudioOutput> m_output;
    std::unique_ptr<QMediaPlayer> m_player;
};
}

std::unique_ptr<VoiceSide> VoiceSide::make(Voice* voice)
{
    return std::make_unique<QtVoice>(voice);
}
