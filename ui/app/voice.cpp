#include "voice.h"

#include <QtCore/QDateTime>
#include <QtCore/QDir>
#include <QtCore/QFile>
#include <QtCore/QFileInfo>
#include <QtCore/QUrl>
#include <QtCore/QUuid>
#include <QtGui/QGuiApplication>

#include <algorithm>

namespace {
const QString None;
const QString Asking = QStringLiteral("asking");
const QString Recording = QStringLiteral("recording");
const QString Ending = QStringLiteral("ending");
}

#if !defined(P99_VOICE)
std::unique_ptr<VoiceSide> VoiceSide::make(Voice*)
{
    return nullptr;
}
#endif

Voice::Voice(const QString& cache, QObject* parent)
    : QObject(parent)
    , m_dir(cache + QStringLiteral("/voice"))
    , m_side(VoiceSide::make(this))
{
    const QDateTime old = QDateTime::currentDateTime().addDays(-1);
    const QFileInfoList left = QDir(m_dir).entryInfoList(QDir::Files);
    for (const QFileInfo& file : left)
        if (file.lastModified() < old)
            QFile::remove(file.absoluteFilePath());
    m_count.setInterval(200);
    connect(&m_count, &QTimer::timeout, this, &Voice::count);
    connect(&m_follow, &QTimer::timeout, this, &Voice::follow);
#if defined(Q_OS_ANDROID) || defined(Q_OS_IOS)
    connect(qGuiApp, &QGuiApplication::applicationStateChanged, this, [this](Qt::ApplicationState state) {
        if (state == Qt::ApplicationSuspended || state == Qt::ApplicationHidden) {
            finish();
            pause();
        }
    });
#endif
}

Voice::~Voice()
{
    m_side.reset();
}

void Voice::turn(const QString& stage)
{
    if (m_stage == stage)
        return;
    m_stage = stage;
    emit stageChanged();
}

void Voice::record()
{
    if (!m_side || m_stage != None)
        return;
    pause();
    turn(Asking);
    const int run = ++m_run;
    m_side->ask([this, run](bool allowed) {
        if (run != m_run)
            return;
        const auto stop = [this](const QString& why) {
            turn(None);
            emit refused(why);
        };
        if (!allowed)
            return stop(QStringLiteral("P99 can't use the microphone: allow it in this device's settings."));
        QDir().mkpath(m_dir);
        QFile::setPermissions(m_dir, QFile::ReadOwner | QFile::WriteOwner | QFile::ExeOwner);
        m_file = m_dir + QLatin1Char('/') + QStringLiteral("voice-") + QUuid::createUuid().toString(QUuid::WithoutBraces).left(8) + QStringLiteral(".m4a");
        if (!m_side->record(m_file)) {
            QFile::remove(m_file);
            return stop(QStringLiteral("No microphone was found."));
        }
        m_since.start();
        m_taken = 0;
        emit takenChanged();
        m_count.start();
        turn(Recording);
    });
}

void Voice::count()
{
    const int now = int(qMin<qint64>(Most, m_since.elapsed()));
    if (now / 1000 != m_taken / 1000) {
        m_taken = now / 1000 * 1000;
        emit takenChanged();
    }
    if (now >= Most)
        finish();
}

void Voice::finish()
{
    if (m_stage == Recording)
        end(true);
}

void Voice::discard()
{
    if (m_stage == Asking) {
        ++m_run;
        turn(None);
    } else if (m_stage == Recording) {
        end(false);
    } else {
        m_keep = false;
    }
}

void Voice::end(bool keep)
{
    m_count.stop();
    m_keep = keep;
    const int ms = int(std::clamp<qint64>(m_since.elapsed(), 1, Most));
    turn(Ending);
    m_side->finish([this, ms](bool kept) {
        const QString file = m_file;
        turn(None);
        if (m_keep && kept && QFileInfo(file).size() > 0) {
            emit heard(file, ms);
            return;
        }
        QFile::remove(file);
        if (m_keep)
            emit refused(QStringLiteral("The voice note wasn't recorded; try again."));
    });
}

void Voice::take(const QString& source, bool sounding, qreal at)
{
    const bool moved = m_source != source;
    const bool turned = m_sounding != sounding;
    const bool went = m_at != at;
    m_source = source;
    m_sounding = sounding;
    m_at = at;
    if (moved)
        emit sourceChanged();
    if (turned)
        emit soundingChanged();
    if (went)
        emit atChanged();
}

void Voice::play(const QString& source, const QString& type, int ms, qreal from)
{
    if (!m_side || m_stage != None || source.isEmpty())
        return;
    const QUrl url(source);
    const QString file = url.isLocalFile() ? url.toLocalFile() : source;
    m_ms = qMax(1, ms);
    const qreal start = from >= 0.99 ? 0 : qMax<qreal>(0, from);
    m_side->pause();
    if (!m_side->play(file, type, int(start * m_ms))) {
        take(source, true, start);
        return broken();
    }
    take(source, true, start);
    m_follow.start(qBound(16, m_ms / 300, 100));
}

void Voice::pause()
{
    if (!m_sounding)
        return;
    follow();
    if (!m_sounding)
        return;
    m_follow.stop();
    m_side->pause();
    take(m_source, false, m_at);
}

void Voice::follow()
{
    const int now = m_side->at();
    if (now >= 0)
        take(m_source, m_sounding, qMin<qreal>(1, qreal(now) / m_ms));
}

void Voice::over()
{
    m_follow.stop();
    m_side->pause();
    take(QString(), false, 0);
}

void Voice::broken()
{
    const QString source = m_source;
    over();
    if (!source.isEmpty())
        emit unplayable(source);
}

void Voice::remove(const QString& path)
{
    if (QFileInfo(path).absolutePath() != QFileInfo(m_dir).absoluteFilePath())
        return;
    if (m_source == path) {
        pause();
        over();
    }
    QFile::remove(path);
}
