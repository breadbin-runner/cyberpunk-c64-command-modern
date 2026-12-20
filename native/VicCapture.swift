// Input: one 16-entry BGRA palette, then fixed-size pairs of VIC video
// and 48 kHz stereo s16le. The two tracks share an integer frame clock.
import Foundation
import AVFoundation
import CoreMedia
import CoreVideo

enum CaptureError: Error { case input, video, audio, writer }
let input = FileHandle.standardInput
func readBlock(_ count: Int) throws -> Data? {
    var data = Data()
    while data.count < count {
        guard let part = try input.read(upToCount: count - data.count), !part.isEmpty else {
            if data.isEmpty { return nil }
            throw CaptureError.input
        }
        data.append(part)
    }
    return data
}
func appendAudio(_ bytes: Data, _ start: Int64, _ format: CMAudioFormatDescription,
                 _ track: AVAssetWriterInput) throws {
    var block: CMBlockBuffer?
    guard CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil,
        blockLength: bytes.count, blockAllocator: kCFAllocatorDefault, customBlockSource: nil,
        offsetToData: 0, dataLength: bytes.count, flags: 0, blockBufferOut: &block) == noErr,
        let buf = block else { throw CaptureError.audio }
    let status = bytes.withUnsafeBytes { p in
        CMBlockBufferReplaceDataBytes(with: p.baseAddress!, blockBuffer: buf,
            offsetIntoDestination: 0, dataLength: bytes.count)
    }
    var sample: CMSampleBuffer?
    var info = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: 48000),
        presentationTimeStamp: CMTime(value: start, timescale: 48000), decodeTimeStamp: .invalid)
    var size = 4
    guard status == noErr, CMSampleBufferCreateReady(allocator: nil, dataBuffer: buf,
        formatDescription: format, sampleCount: bytes.count / 4, sampleTimingEntryCount: 1,
        sampleTimingArray: &info, sampleSizeEntryCount: 1, sampleSizeArray: &size,
        sampleBufferOut: &sample) == noErr, let sample, track.append(sample) else { throw CaptureError.audio }
}
func capture() throws {
    guard CommandLine.arguments.count == 4, let lines = Int(CommandLine.arguments[2]),
        [240,272].contains(lines), let palette = try readBlock(64) else { throw CaptureError.input }
    let fps = lines == 272 ? 50 : 60, samples = 48000/fps
    let withAudio = CommandLine.arguments[3] == "stereo"
    let output = URL(fileURLWithPath: CommandLine.arguments[1])
    let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
    let w = 768, h = lines*2
    let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h,
        AVVideoCompressionPropertiesKey: [
            AVVideoAverageBitRateKey: 6000000, AVVideoExpectedSourceFrameRateKey: fps,
            AVVideoMaxKeyFrameIntervalKey: fps, AVVideoAllowFrameReorderingKey: false,
            AVVideoPixelAspectRatioKey: [AVVideoPixelAspectRatioHorizontalSpacingKey: lines,
                                         AVVideoPixelAspectRatioVerticalSpacingKey: 288]
        ]
    ])
    video.expectsMediaDataInRealTime = true
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video,
        sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: w, kCVPixelBufferHeightKey as String: h])
    guard writer.canAdd(video) else { throw CaptureError.video }
    writer.add(video)
    let audio = AVAssetWriterInput(mediaType: .audio, outputSettings: [
        AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000,
        AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192000])
    audio.expectsMediaDataInRealTime = true
    var description: CMAudioFormatDescription?
    var spec = AudioStreamBasicDescription(mSampleRate: 48000, mFormatID: kAudioFormatLinearPCM,
        mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
        mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2,
        mBitsPerChannel: 16, mReserved: 0)
    if withAudio {
        guard writer.canAdd(audio), CMAudioFormatDescriptionCreate(allocator: nil, asbd: &spec,
            layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil,
            formatDescriptionOut: &description) == noErr else { throw CaptureError.audio }
        writer.add(audio)
    }
    guard writer.startWriting() else { throw writer.error ?? CaptureError.writer }
    writer.startSession(atSourceTime: .zero)
    let colors = (0..<16).map { offset in palette.withUnsafeBytes {
        $0.loadUnaligned(fromByteOffset: offset*4, as: UInt32.self)
    }}
    let pairs = (0..<16).map { UInt64(colors[$0]) * 0x100000001 }
    func ready(_ track: AVAssetWriterInput) throws {
        let start = ProcessInfo.processInfo.systemUptime
        while !track.isReadyForMoreMediaData {
            guard writer.status == .writing, ProcessInfo.processInfo.systemUptime-start < 5
                else { throw writer.error ?? CaptureError.writer }
            Thread.sleep(forTimeInterval: 0.002)
        }
    }
    var index: Int64 = 0
    while let frame = try readBlock(192*lines) {
        try autoreleasepool {
            try ready(video)
            var pixel: CVPixelBuffer?
            guard let pool = adaptor.pixelBufferPool,
                  CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixel) == kCVReturnSuccess, let pixel
                  else { throw CaptureError.video }
            CVPixelBufferLockBaseAddress(pixel, [])
            let base = CVPixelBufferGetBaseAddress(pixel)!, stride = CVPixelBufferGetBytesPerRow(pixel)
            frame.withUnsafeBytes { (p: UnsafeRawBufferPointer) in
                for y in 0..<lines {
                    let row = base.advanced(by: 2*y*stride).assumingMemoryBound(to: UInt64.self)
                    for x in 0..<192 {
                        let b = Int(p[y*192+x])
                        row[2*x] = pairs[b & 15]
                        row[2*x+1] = pairs[b >> 4]
                    }
                    memcpy(base.advanced(by: (2*y+1)*stride), row, w*4)
                }
            }
            CVPixelBufferUnlockBaseAddress(pixel, [])
            guard adaptor.append(pixel, withPresentationTime: CMTime(value: index, timescale: Int32(fps)))
                else { throw writer.error ?? CaptureError.video }
            if withAudio {
                guard let data = try readBlock(4*samples), let format = description else { throw CaptureError.input }
                try ready(audio)
                try appendAudio(data, index*Int64(samples), format, audio)
            }
        }
        index += 1
    }
    guard index > 0 else { throw CaptureError.input }
    writer.endSession(atSourceTime: CMTime(value: index, timescale: Int32(fps)))
    video.markAsFinished()
    if withAudio { audio.markAsFinished() }
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    done.wait()
    guard writer.status == .completed else { throw writer.error ?? CaptureError.writer }
}
do { try capture() } catch {
    FileHandle.standardError.write(Data("MP4: \(error)\n".utf8))
    exit(1)
}
